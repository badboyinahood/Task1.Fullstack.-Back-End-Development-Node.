#!/usr/bin/env node

import path from 'node:path';
import { Scanner } from './lib/scanner.js';
import { DuplicateFinder } from './lib/duplicates.js';
import { Organizer, CATEGORIES } from './lib/organizer.js';
import { Cleanup } from './lib/cleanup.js';
import { daysSince, describeFileError, drawProgressBar, formatSize } from './lib/utils.js';

const SEPARATOR = '━'.repeat(42);

function printUsage() {
  console.log(`
File Organizer

Usage:
  node file-organizer.js scan <directory>
  node file-organizer.js duplicates <directory>
  node file-organizer.js organize <directory> --output <directory>
  node file-organizer.js cleanup <directory> --older-than <days> [--confirm]

Commands:
  scan         Show file counts, sizes, types, and age statistics
  duplicates   Find identical files using SHA-256 hashes
  organize     Copy files into category folders
  cleanup      Preview or delete files older than a given age
`);
}

function optionValue(args, option) {
  const index = args.indexOf(option);
  return index === -1 ? undefined : args[index + 1];
}

function updateProgress(label, current, total) {
  const line = `${label} ${drawProgressBar(current, total)}`;

  if (process.stdout.isTTY) {
    process.stdout.write(`\r${line}`);
    if (current === total) process.stdout.write('\n');
  } else if (current === total) {
    console.log(line);
  }
}

function reportError(error, target) {
  console.error(`❌ ${describeFileError(error, target)}`);
}

async function runScan(directory) {
  const scanner = new Scanner();

  scanner.on('scan-start', ({ directory: root }) => console.log(`📂 Scanning: ${path.resolve(root)}`));
  scanner.on('file-found', ({ processed, total }) => updateProgress('Processing...', processed, total));
  scanner.on('file-error', ({ error, path: filePath }) => reportError(error, filePath));

  const result = await scanner.scan(directory);

  console.log(`\n📊 Scan Results:\n${SEPARATOR}`);
  console.log(`Total files: ${result.totalFiles}`);
  console.log(`Total size: ${formatSize(result.totalSize)}\n`);
  console.log('By File Type:');

  const types = [...result.byType.entries()].sort((a, b) => b[1].totalSize - a[1].totalSize);
  for (const [extension, data] of types) {
    console.log(`  ${extension.padEnd(10)} ${String(data.count).padStart(5)} files   ${formatSize(data.totalSize)}`);
  }

  console.log('\nFile Age:');
  console.log(`  Last 7 days:    ${result.age.last7Days} files`);
  console.log(`  Last 30 days:   ${result.age.last30Days} files`);
  console.log(`  Older than 90:  ${result.age.olderThan90Days} files`);
  console.log('\nLargest files:');

  result.largest.forEach((file, index) => {
    console.log(`  ${index + 1}. ${file.name} — ${formatSize(file.size)}`);
  });

  if (result.oldest) {
    console.log(`\nOldest file: ${result.oldest.name} (modified ${daysSince(result.oldest.mtime)} days ago)`);
  }
}

async function runDuplicates(directory) {
  const finder = new DuplicateFinder();

  finder.on('search-start', ({ directory: root }) =>
    console.log(`🔍 Searching for duplicates in: ${path.resolve(root)}`),
  );
  finder.on('file-processed', ({ processed, total }) =>
    updateProgress('Calculating hashes...', processed, total),
  );
  finder.on('file-error', ({ error, path: filePath }) => reportError(error, filePath));

  const result = await finder.find(directory);
  console.log(`\nFound ${result.groups.length} duplicate group(s) (${formatSize(result.wastedSize)} wasted):`);

  result.groups.forEach((group, index) => {
    console.log(`\n${SEPARATOR}`);
    console.log(`Group ${index + 1} (${group.files.length} copies, ${formatSize(group.size)} each):`);
    console.log(`  SHA-256: ${group.hash}`);
    group.files.forEach((file) => console.log(`  📄 ${file.path}`));
    console.log(`  Wasted space: ${formatSize(group.wastedSize)}`);
  });

  console.log(`\n💾 Total wasted space: ${formatSize(result.wastedSize)}`);
}

async function runOrganize(source, output) {
  const organizer = new Organizer();

  console.log(`📦 Organizing: ${path.resolve(source)}`);
  console.log(`Target: ${path.resolve(output)}\n`);
  organizer.on('folder-created', ({ category }) => console.log(`  ✓ ${category}/`));
  organizer.on('copy-complete', ({ copiedFiles, total }) =>
    updateProgress('Copying files...', copiedFiles, total),
  );
  organizer.on('copy-error', ({ error, path: filePath }) => reportError(error, filePath));

  const result = await organizer.organize(source, output);
  console.log('\n✅ Organization complete!\n\nSummary:');

  for (const category of Object.keys(CATEGORIES)) {
    console.log(`  ${category.padEnd(10)} ${result.summary[category]} files → ${path.join(result.output, category)}/`);
  }

  console.log(`\nTotal copied: ${result.copiedFiles} files (${formatSize(result.totalSize)})`);
}

async function runCleanup(directory, olderThanDays, confirm) {
  const cleanup = new Cleanup();

  console.log(`🧹 Cleanup: ${path.resolve(directory)}`);
  console.log(`Looking for files older than ${olderThanDays} days...`);
  cleanup.on('file-error', ({ error, path: filePath }) => reportError(error, filePath));
  cleanup.on('delete-error', ({ error, path: filePath }) => reportError(error, filePath));
  cleanup.on('file-deleted', ({ deletedFiles, total }) =>
    updateProgress('Deleting...', deletedFiles, total),
  );

  const result = await cleanup.run(directory, olderThanDays, confirm);
  console.log(`\nFound ${result.files.length} file(s) to delete:\n${SEPARATOR}`);

  for (const file of result.files) {
    console.log(`${file.path}`);
    console.log(`  Size: ${formatSize(file.size)}`);
    console.log(`  Modified: ${file.daysOld} days ago (${file.mtime.toISOString().slice(0, 10)})\n`);
  }

  console.log(`${SEPARATOR}\nTotal: ${result.files.length} files (${formatSize(result.totalSize)})`);

  if (result.dryRun) {
    console.log('\n⚠️  DRY RUN MODE: No files were deleted.');
    console.log('To delete these files, run the same command with --confirm.');
  } else {
    console.log(`\n✅ Cleanup complete! Deleted ${result.deletedFiles} files (${formatSize(result.freedSize)} freed).`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const [command, directory] = args;

  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    return;
  }

  if (!command || !directory) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  switch (command) {
    case 'scan':
      await runScan(directory);
      break;
    case 'duplicates':
      await runDuplicates(directory);
      break;
    case 'organize': {
      const output = optionValue(args, '--output');
      if (!output || output.startsWith('--')) throw new Error('Option --output requires a directory.');
      await runOrganize(directory, output);
      break;
    }
    case 'cleanup': {
      const rawDays = optionValue(args, '--older-than');
      const days = Number(rawDays);
      if (!rawDays || !Number.isFinite(days) || days < 0) {
        throw new Error('Option --older-than requires a non-negative number of days.');
      }
      await runCleanup(directory, days, args.includes('--confirm'));
      break;
    }
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

try {
  await main();
} catch (error) {
  reportError(error, process.argv[3] ?? 'command');
  process.exitCode = 1;
}
