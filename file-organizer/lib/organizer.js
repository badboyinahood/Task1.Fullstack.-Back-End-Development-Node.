import path from 'node:path';
import { createReadStream, createWriteStream } from 'node:fs';
import { EventEmitter } from 'node:events';
import { access, copyFile, mkdir } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { collectFiles, inspectFile } from './utils.js';

const LARGE_FILE_SIZE = 10 * 1024 * 1024;

export const CATEGORIES = {
  Documents: ['.pdf', '.docx', '.doc', '.txt', '.md', '.xlsx', '.xls', '.pptx'],
  Images: ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.bmp'],
  Archives: ['.zip', '.rar', '.tar', '.gz', '.7z'],
  Code: ['.js', '.mjs', '.cjs', '.ts', '.py', '.java', '.cpp', '.html', '.css', '.json'],
  Videos: ['.mp4', '.avi', '.mkv', '.mov', '.webm'],
  Other: [],
};

function categoryFor(extension) {
  return Object.entries(CATEGORIES).find(([, extensions]) =>
    extensions.includes(extension),
  )?.[0] ?? 'Other';
}

async function pathExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function availablePath(directory, filename) {
  const extension = path.extname(filename);
  const basename = path.basename(filename, extension);
  let candidate = path.join(directory, filename);
  let suffix = 1;

  while (await pathExists(candidate)) {
    candidate = path.join(directory, `${basename}(${suffix})${extension}`);
    suffix += 1;
  }

  return candidate;
}

export class Organizer extends EventEmitter {
  async organize(source, output) {
    const sourceRoot = path.resolve(source);
    const outputRoot = path.resolve(output);

    if (outputRoot === sourceRoot || outputRoot.startsWith(`${sourceRoot}${path.sep}`)) {
      throw new Error('The output directory must be outside the source directory.');
    }

    const paths = await collectFiles(sourceRoot);
    const summary = Object.fromEntries(Object.keys(CATEGORIES).map((name) => [name, 0]));

    for (const category of Object.keys(CATEGORIES)) {
      const categoryPath = path.join(outputRoot, category);
      await mkdir(categoryPath, { recursive: true });
      this.emit('folder-created', { category, path: categoryPath });
    }

    let copiedFiles = 0;
    let totalSize = 0;

    for (const filePath of paths) {
      try {
        const file = await inspectFile(filePath);
        const category = categoryFor(file.extension);
        const target = await availablePath(path.join(outputRoot, category), file.name);

        this.emit('copy-start', { file, target, category });

        if (file.size >= LARGE_FILE_SIZE) {
          await pipeline(createReadStream(file.path), createWriteStream(target, { flags: 'wx' }));
        } else {
          await copyFile(file.path, target);
        }

        copiedFiles += 1;
        totalSize += file.size;
        summary[category] += 1;
        this.emit('copy-complete', { file, target, category, copiedFiles, total: paths.length });
      } catch (error) {
        this.emit('copy-error', { error, path: filePath });
      }
    }

    const result = { summary, copiedFiles, totalSize, output: outputRoot };
    this.emit('organization-complete', result);
    return result;
  }
}
