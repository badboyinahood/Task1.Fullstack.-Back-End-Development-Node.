import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { EventEmitter } from 'node:events';
import { collectFiles, inspectFile } from './utils.js';

function calculateHash(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);

    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

export class DuplicateFinder extends EventEmitter {
  async find(directory) {
    this.emit('search-start', { directory });

    const paths = await collectFiles(directory);
    const bySize = new Map();

    // Files with unique sizes cannot be duplicates, so hashing them is unnecessary.
    for (const filePath of paths) {
      try {
        const file = await inspectFile(filePath);
        const sameSize = bySize.get(file.size) ?? [];
        sameSize.push(file);
        bySize.set(file.size, sameSize);
      } catch (error) {
        this.emit('file-error', { error, path: filePath });
      }
    }

    const candidates = [...bySize.values()].filter((group) => group.length > 1).flat();
    const byHash = new Map();
    let processed = 0;

    for (const file of candidates) {
      try {
        const hash = await calculateHash(file.path);
        const group = byHash.get(hash) ?? [];
        group.push(file);
        byHash.set(hash, group);
      } catch (error) {
        this.emit('file-error', { error, path: file.path });
      } finally {
        processed += 1;
        this.emit('file-processed', { processed, total: candidates.length });
      }
    }

    const groups = [...byHash.entries()]
      .filter(([, files]) => files.length > 1)
      .map(([hash, files]) => ({
        hash,
        files,
        size: files[0].size,
        wastedSize: files[0].size * (files.length - 1),
      }));

    const result = {
      groups,
      wastedSize: groups.reduce((sum, group) => sum + group.wastedSize, 0),
      scannedFiles: paths.length,
    };

    this.emit('duplicates-found', result);
    return result;
  }
}
