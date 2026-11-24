import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

/** Publish a complete JSON document using a rename on the destination filesystem. */
export function writeJsonAtomic(file: string, value: unknown): number {
  const temp = path.join(path.dirname(file), `.vault-${randomUUID()}.tmp`);
  const fd = fs.openSync(temp, 'wx', 0o600);
  try {
    let json: string;
    try {
      json = JSON.stringify(value, null, 2);
      fs.writeFileSync(fd, json, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, file);
    return Buffer.byteLength(json);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
