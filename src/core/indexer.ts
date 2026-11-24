import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { VaultDB } from './db.js';
import type { NormalizedSession } from './types.js';
import { getDataDir } from './paths.js';

const id = z.string().min(1);
const sessionSchema = z.object({
  schema_version: z.literal('1.0'),
  id,
  agent: z.enum(['pi', 'opencode', 'agy', 'freebuff', 'hermes', 'codex']),
  machine: z.object({ id, name: z.string(), hostname: z.string(), platform: z.string() }),
  session: z.object({
    native_id: id, title: z.string(), workspace: z.string().optional(),
    created_at: id, updated_at: id,
  }),
  messages: z.array(z.object({
    id, role: z.enum(['user', 'assistant', 'system', 'tool', 'thinking']),
    content: z.string(), timestamp: z.string().optional(),
    step_index: z.int().optional(), has_tool_calls: z.boolean().optional(),
  })),
});

export interface ReindexProgress {
  current: number;
  total: number;
  /** Messages processed so far; provisional until reindexAll returns successfully. */
  messageCount: number;
  session?: NormalizedSession;
}

export type ProgressCallback = (progress: ReindexProgress) => void;
export interface ReindexOptions {
  onProgress?: ProgressCallback;
  batchSize?: number;
}
export interface ReindexResult {
  indexedCount: number;
  messageCount: number;
  errors: number;
  fileErrors: Array<{ filePath: string; message: string }>;
}

// Traverse strictly: a missing/unreadable directory must never look like an empty vault.
function listFiles(dir: string, files: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(file, files);
    else if (entry.name.endsWith('.json') && (entry.isFile() || entry.isSymbolicLink())) files.push(file);
    else if (entry.isSymbolicLink() && fs.statSync(file).isDirectory()) {
      throw new Error(`Cannot rebuild from symlinked directory: ${file}`);
    }
  }
  return files;
}

class InvalidInput extends Error {}

export class Indexer {
  constructor(private db: VaultDB, private dataDir = getDataDir()) {}

  async reindexAll(options: ReindexOptions = {}): Promise<ReindexResult> {
    const batchSize = options.batchSize ?? 50;
    if (!Number.isSafeInteger(batchSize) || batchSize < 1) throw new Error('batchSize must be a positive integer');
    const files = listFiles(path.resolve(this.dataDir)).sort();
    const fileErrors: ReindexResult['fileErrors'] = [];
    let indexedCount = 0;
    let messageCount = 0;
    const seen = new Map<string, string>();

    try {
      this.db.rebuildIndex(() => {
        const batch: Array<{ session: NormalizedSession; filePath: string }> = [];
        const flush = () => {
          if (!batch.length) return;
          this.db.insertSessionsBatch(batch);
          indexedCount += batch.length;
          batch.length = 0;
        };
        for (const [i, filePath] of files.entries()) {
          let session: NormalizedSession | undefined;
          try {
            const input: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            const parsed = sessionSchema.safeParse(input);
            if (!parsed.success) {
              const issue = parsed.error.issues[0];
              throw new Error(`${issue.path.join('.') || 'session'}: ${issue.message}`);
            }
            const previous = seen.get(parsed.data.id);
            if (previous) throw new Error(`Duplicate session id (also in ${previous})`);
            seen.set(parsed.data.id, filePath);
            session = parsed.data;
          } catch (error) {
            fileErrors.push({ filePath, message: error instanceof SyntaxError ? 'Invalid JSON' : String(error) });
          }
          if (session) {
            messageCount += session.messages.length;
            if (!fileErrors.length) batch.push({ session, filePath });
            if (batch.length >= batchSize) flush();
          }
          options.onProgress?.({ current: i + 1, total: files.length, messageCount, session });
        }
        if (fileErrors.length) throw new InvalidInput();
        flush();
      });
    } catch (error) {
      if (!(error instanceof InvalidInput)) throw error;
      return { indexedCount: 0, messageCount: 0, errors: fileErrors.length, fileErrors };
    }
    return { indexedCount, messageCount, errors: 0, fileErrors };
  }
}
