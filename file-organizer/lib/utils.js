import path from 'node:path';
import { readdir, stat } from 'node:fs/promises';

export const DAY_IN_MS = 24 * 60 * 60 * 1000;

export function formatSize(bytes) {
  if (bytes === 0) return '0 B';

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unitIndex = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** unitIndex;
  const decimals = unitIndex === 0 ? 0 : value >= 10 ? 1 : 2;

  return `${value.toFixed(decimals)} ${units[unitIndex]}`;
}

export function daysSince(date) {
  return Math.floor((Date.now() - date.getTime()) / DAY_IN_MS);
}

export function drawProgressBar(current, total, width = 20) {
  const percentage = total === 0 ? 1 : current / total;
  const filled = Math.round(percentage * width);
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)} ${current}/${total}`;
}

export async function collectFiles(directory) {
  const root = path.resolve(directory);
  const entries = await readdir(root, {
    recursive: true,
    withFileTypes: true,
  });

  const files = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;

    // Node supplies parentPath on newer versions and path on Node 18/20.
    const parent = entry.parentPath ?? entry.path ?? root;
    files.push(path.join(parent, entry.name));
  }

  return files;
}

export async function inspectFile(filePath) {
  const fileStats = await stat(filePath);
  return {
    path: filePath,
    name: path.basename(filePath),
    extension: path.extname(filePath).toLowerCase() || '(other)',
    size: fileStats.size,
    mtime: fileStats.mtime,
  };
}

export function describeFileError(error, target) {
  switch (error.code) {
    case 'ENOENT':
      return `Path not found: ${target}`;
    case 'EACCES':
    case 'EPERM':
      return `Permission denied: ${target}`;
    case 'ENOTDIR':
      return `Not a directory: ${target}`;
    case 'EISDIR':
      return `Expected a file but found a directory: ${target}`;
    default:
      return `Could not process ${target}: ${error.message}`;
  }
}
