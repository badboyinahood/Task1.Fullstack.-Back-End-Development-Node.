import { EventEmitter } from 'node:events';
import { unlink } from 'node:fs/promises';
import { collectFiles, daysSince, inspectFile } from './utils.js';

export class Cleanup extends EventEmitter {
  async run(directory, olderThanDays, confirm = false) {
    this.emit('cleanup-start', { directory, olderThanDays, confirm });

    const paths = await collectFiles(directory);
    const oldFiles = [];

    for (const filePath of paths) {
      try {
        const file = await inspectFile(filePath);
        file.daysOld = daysSince(file.mtime);

        if (file.daysOld > olderThanDays) {
          oldFiles.push(file);
          this.emit('file-found', file);
        }
      } catch (error) {
        this.emit('file-error', { error, path: filePath });
      }
    }

    let deletedFiles = 0;
    let freedSize = 0;

    if (confirm) {
      for (const file of oldFiles) {
        try {
          await unlink(file.path);
          deletedFiles += 1;
          freedSize += file.size;
          this.emit('file-deleted', { file, deletedFiles, total: oldFiles.length });
        } catch (error) {
          this.emit('delete-error', { error, path: file.path });
        }
      }
    }

    const result = {
      files: oldFiles,
      totalSize: oldFiles.reduce((sum, file) => sum + file.size, 0),
      deletedFiles,
      freedSize,
      dryRun: !confirm,
    };

    this.emit('cleanup-complete', result);
    return result;
  }
}
