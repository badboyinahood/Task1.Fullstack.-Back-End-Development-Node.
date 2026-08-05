import { EventEmitter } from 'node:events';
import { collectFiles, daysSince, inspectFile } from './utils.js';

export class Scanner extends EventEmitter {
  async scan(directory) {
    this.emit('scan-start', { directory });

    const paths = await collectFiles(directory);
    const files = [];
    const byType = new Map();

    for (const filePath of paths) {
      try {
        const file = await inspectFile(filePath);
        files.push(file);

        const type = byType.get(file.extension) ?? { count: 0, totalSize: 0 };
        type.count += 1;
        type.totalSize += file.size;
        byType.set(file.extension, type);

        this.emit('file-found', { file, processed: files.length, total: paths.length });
      } catch (error) {
        this.emit('file-error', { error, path: filePath });
      }
    }

    const sortedBySize = [...files].sort((a, b) => b.size - a.size);
    const sortedByAge = [...files].sort((a, b) => a.mtime - b.mtime);
    const statistics = {
      totalFiles: files.length,
      totalSize: files.reduce((sum, file) => sum + file.size, 0),
      byType,
      age: {
        last7Days: files.filter((file) => daysSince(file.mtime) <= 7).length,
        last30Days: files.filter((file) => daysSince(file.mtime) <= 30).length,
        olderThan90Days: files.filter((file) => daysSince(file.mtime) > 90).length,
      },
      largest: sortedBySize.slice(0, 3),
      oldest: sortedByAge[0] ?? null,
    };

    this.emit('scan-complete', statistics);
    return statistics;
  }
}
