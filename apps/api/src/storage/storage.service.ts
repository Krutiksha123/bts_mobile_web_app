import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { createReadStream, existsSync, mkdirSync, promises as fs } from 'fs';
import { join, resolve } from 'path';

/**
 * File storage for attachments. Stores on local disk under UPLOAD_DIR
 * (default ./uploads). Swap for S3-compatible storage at deployment by
 * keeping the same three methods.
 */
@Injectable()
export class StorageService {
  private readonly root = resolve(process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads'));
  static readonly MAX_BYTES = 10 * 1024 * 1024;

  constructor() {
    if (!existsSync(this.root)) mkdirSync(this.root, { recursive: true });
  }

  async save(buffer: Buffer): Promise<string> {
    const key = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}`;
    const path = this.pathFor(key);
    await fs.mkdir(join(path, '..'), { recursive: true });
    await fs.writeFile(path, buffer);
    return key;
  }

  stream(key: string) {
    const path = this.pathFor(key);
    if (!existsSync(path)) throw new NotFoundException('File not found');
    return createReadStream(path);
  }

  async remove(key: string) {
    await fs.rm(this.pathFor(key), { force: true });
  }

  private pathFor(key: string) {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root)) throw new NotFoundException('File not found');
    return p;
  }
}
