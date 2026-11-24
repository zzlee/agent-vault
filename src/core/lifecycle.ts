import fs from 'node:fs';
import path from 'node:path';
import fg from 'fast-glob';
import type { VaultDB } from './db.js';
import type { NormalizedSession, AgentType } from './types.js';
import { getDataDir, getDbPath } from './paths.js';
import { writeJsonAtomic } from './atomic-json.js';

export interface ArchiveOptions {
  before?: string;
  agent?: AgentType;
  sessionId?: string;
  dryRun?: boolean;
}

export interface ArchiveResult {
  dryRun: boolean;
  archivedSessions: number;
  archivedMessages: number;
  sessions: Array<{
    id: string;
    title: string;
    agent: string;
    updatedAt: string;
    messageCount: number;
  }>;
}

export interface UnarchiveResult {
  success: boolean;
  sessionId: string;
  agent: string;
  title: string;
  filePath: string;
}

export interface PruneOptions {
  olderThan?: string;
  maxToolChars?: number;
  agent?: AgentType;
  sessionId?: string;
  dryRun?: boolean;
}

export interface PruneResult {
  dryRun: boolean;
  scannedSessions: number;
  prunedSessions: number;
  prunedMessages: number;
  bytesSaved: number;
}

export interface VacuumResult {
  beforeBytes: number;
  afterBytes: number;
  bytesReclaimed: number;
}

/**
 * Parses duration or date strings into millisecond epoch timestamp.
 * Supports: '90d', '30d', '12h', '6m'/'6mo', '1y', or ISO dates like '2026-06-01'.
 */
export function parseTimeCutoff(input: string): number {
  const trimmed = input.trim();

  // Check duration patterns (e.g. 90d, 12h, 4w, 6mo, 1y)
  const durationMatch = trimmed.match(/^(\d+)\s*(h|d|w|m|mo|y)$/i);
  if (durationMatch) {
    const value = parseInt(durationMatch[1], 10);
    const unit = durationMatch[2].toLowerCase();
    const now = Date.now();

    switch (unit) {
      case 'h':
        return now - value * 60 * 60 * 1000;
      case 'd':
        return now - value * 24 * 60 * 60 * 1000;
      case 'w':
        return now - value * 7 * 24 * 60 * 60 * 1000;
      case 'm':
      case 'mo':
        return now - value * 30 * 24 * 60 * 60 * 1000;
      case 'y':
        return now - value * 365 * 24 * 60 * 60 * 1000;
    }
  }

  // Fallback to Date parsing
  const parsed = new Date(trimmed).getTime();
  if (isNaN(parsed)) {
    throw new Error(`Invalid time or date format: "${input}". Use formats like "90d", "30d", or "YYYY-MM-DD".`);
  }
  return parsed;
}

// Canonical session filenames are the full IDs, including the machine identifier.
function selectFiles(files: string[], requested?: string): string[] {
  if (requested === undefined) return files;
  const needle = requested.trim();
  if (!needle) throw new Error('Session ID must not be empty');
  const id = (file: string) => path.basename(file, '.json');
  const exact = files.filter(file => id(file) === needle);
  const matches = exact.length ? exact : files.filter(file => id(file).includes(needle));
  if (!matches.length) throw new Error(`Session matching "${needle}" was not found`);
  if (matches.length > 1) {
    throw new Error(`Ambiguous session ID "${needle}": ${matches.map(id).sort().join(', ')}`);
  }
  return matches;
}

export class LifecycleManager {
  private db: VaultDB;
  private dataDir: string;
  private archiveDir: string;

  constructor(db: VaultDB, dataDir?: string, archiveDir?: string) {
    this.db = db;
    this.dataDir = dataDir || getDataDir();
    this.archiveDir = archiveDir ?? path.join(path.dirname(this.dataDir), 'archive');
  }

  /**
   * Archives sessions older than the specified cutoff date, moving them
   * from data/sessions/ to data/archive/ and removing them from the active SQLite database.
   */
  public async archive(options: ArchiveOptions = {}): Promise<ArchiveResult> {
    const isDryRun = Boolean(options.dryRun);
    const cutoffMs = options.before ? parseTimeCutoff(options.before) : undefined;

    const globPattern = options.agent ? `${options.agent}/*.json` : '**/*.json';
    const files = await fg(globPattern, {
      cwd: this.dataDir,
      absolute: true,
    });

    const matchingSessions: Array<{
      file: string;
      session: NormalizedSession;
    }> = [];

    for (const file of selectFiles(files, options.sessionId)) {
      try {
        const raw = fs.readFileSync(file, 'utf-8');
        const session = JSON.parse(raw) as NormalizedSession;
        if (!session || !session.id || !session.session) continue;

        if (options.agent && session.agent !== options.agent) {
          continue;
        }

        if (cutoffMs !== undefined) {
          const sessionTime = new Date(session.session.updated_at || session.session.created_at).getTime();
          if (isNaN(sessionTime) || sessionTime >= cutoffMs) {
            continue;
          }
        }

        matchingSessions.push({ file, session });
      } catch (error) {
        throw new Error(`Failed to read ${file}: ${error}`, { cause: error });
      }
    }

    let archivedMessages = 0;
    const archivedDetails: ArchiveResult['sessions'] = [];

    for (const { file, session } of matchingSessions) {
      const msgCount = session.messages ? session.messages.length : 0;
      archivedMessages += msgCount;
      archivedDetails.push({
        id: session.id,
        title: session.session.title || '(untitled)',
        agent: session.agent,
        updatedAt: session.session.updated_at,
        messageCount: msgCount,
      });

      if (!isDryRun) {
        const destAgentDir = path.join(this.archiveDir, session.agent);
        fs.mkdirSync(destAgentDir, { recursive: true });
        const destFile = path.join(destAgentDir, path.basename(file));

        if (fs.existsSync(destFile)) throw new Error(`Archive destination already exists: ${destFile}`);
        fs.renameSync(file, destFile);
        this.db.deleteSession(session.id);
      }
    }

    return {
      dryRun: isDryRun,
      archivedSessions: matchingSessions.length,
      archivedMessages,
      sessions: archivedDetails,
    };
  }

  /**
   * Restores an archived session back to data/sessions/ and re-inserts it into the active SQLite database.
   */
  public async unarchive(sessionId: string): Promise<UnarchiveResult> {
    if (!fs.existsSync(this.archiveDir)) {
      throw new Error(`Archive directory does not exist: ${this.archiveDir}`);
    }

    const files = await fg('**/*.json', {
      cwd: this.archiveDir,
      absolute: true,
    });

    const [targetFile] = selectFiles(files, sessionId);

    const raw = fs.readFileSync(targetFile, 'utf-8');
    const session = JSON.parse(raw) as NormalizedSession;

    const destAgentDir = path.join(this.dataDir, session.agent);
    fs.mkdirSync(destAgentDir, { recursive: true });
    const destFile = path.join(destAgentDir, path.basename(targetFile));

    if (fs.existsSync(destFile)) throw new Error(`Active destination already exists: ${destFile}`);
    fs.renameSync(targetFile, destFile);
    this.db.upsertSession(session, destFile);

    return {
      success: true,
      sessionId: session.id,
      agent: session.agent,
      title: session.session.title || '(untitled)',
      filePath: destFile,
    };
  }

  /**
   * Prunes oversized tool outputs and build logs from older sessions, keeping the
   * critical start and end of tool results while removing intermediate verbose lines.
   */
  public async prune(options: PruneOptions = {}): Promise<PruneResult> {
    const isDryRun = Boolean(options.dryRun);
    const maxToolChars = options.maxToolChars || 1500;
    const cutoffMs = options.olderThan ? parseTimeCutoff(options.olderThan) : parseTimeCutoff('30d');

    const globPattern = options.agent ? `${options.agent}/*.json` : '**/*.json';
    const files = await fg(globPattern, {
      cwd: this.dataDir,
      absolute: true,
    });

    let scannedSessions = 0;
    let prunedSessions = 0;
    let prunedMessages = 0;
    let bytesSaved = 0;

    for (const file of selectFiles(files, options.sessionId)) {
      try {
        const raw = fs.readFileSync(file, 'utf-8');
        const session = JSON.parse(raw) as NormalizedSession;
        if (!session || !session.id || !session.messages) continue;

        if (options.agent && session.agent !== options.agent) {
          continue;
        }

        const sessionTime = new Date(session.session.updated_at || session.session.created_at).getTime();
        if (!isNaN(sessionTime) && sessionTime >= cutoffMs && !options.sessionId) {
          // Session is newer than cutoff and wasn't explicitly targeted
          continue;
        }

        scannedSessions++;
        let modifiedMessages = 0;

        for (const msg of session.messages) {
          const isToolRole = msg.role === 'tool';
          const hasToolCallContent = msg.content && (msg.content.includes('[Tool Result') || msg.content.includes('[Tool Call:'));

          if ((isToolRole || hasToolCallContent) && msg.content.length > maxToolChars) {
            const originalLength = msg.content.length;
            const headSize = Math.floor(maxToolChars * 0.4);
            const tailSize = Math.floor(maxToolChars * 0.2);
            const omittedChars = originalLength - (headSize + tailSize);

            if (omittedChars > 100) {
              const head = msg.content.slice(0, headSize);
              const tail = msg.content.slice(-tailSize);
              const truncatedContent = `${head}\n\n[... Output truncated: ${omittedChars.toLocaleString()} characters omitted by agent-vault prune ...]\n\n${tail}`;

              const diff = originalLength - truncatedContent.length;
              if (diff > 0) {
                msg.content = truncatedContent;
                modifiedMessages++;
              }
            }
          }
        }

        if (modifiedMessages) {
          const newSize = isDryRun
            ? Buffer.byteLength(JSON.stringify(session, null, 2))
            : writeJsonAtomic(file, session);
          if (!isDryRun) {
            try {
              this.db.upsertSession(session, file);
            } catch (error) {
              throw new Error(`Saved pruned JSON, but indexing failed: ${error}. Run agent-vault reindex.`, { cause: error });
            }
          }
          bytesSaved += Buffer.byteLength(raw) - newSize;
          prunedSessions++;
          prunedMessages += modifiedMessages;
        }
      } catch (error) {
        throw new Error(`Failed to prune ${file}: ${error}`, { cause: error });
      }
    }

    return {
      dryRun: isDryRun,
      scannedSessions,
      prunedSessions,
      prunedMessages,
      bytesSaved,
    };
  }

  /**
   * Runs SQLite VACUUM to reclaim disk space and defragment FTS5 index.
   */
  public vacuum(): VacuumResult {
    const dbPath = getDbPath();
    const beforeBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;

    this.db.vacuum();

    const afterBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
    const bytesReclaimed = Math.max(0, beforeBytes - afterBytes);

    return {
      beforeBytes,
      afterBytes,
      bytesReclaimed,
    };
  }
}
