import { execFileSync, spawnSync } from 'node:child_process';
import pc from 'picocolors';
import { isVaultDbHealthy } from '../core/db.js';

export interface PullResult {
  beforeHead: string | null;
  afterHead: string | null;
  dataChanged: boolean;
}

export interface PullWithReindexOptions {
  vaultRoot: string;
  dbPath: string;
  reindex: () => Promise<void>;
  log?: (msg: string) => void;
}

export interface PullWithReindexResult {
  reindexed: boolean;
  reason: 'data_changed' | 'db_unhealthy' | 'up_to_date';
}

function getHeadCommit(cwd: string): string | null {
  const res = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd, encoding: 'utf8' });
  if (res.status !== 0) return null;
  return res.stdout.trim() || null;
}

export function pullVaultData(cwd: string): PullResult {
  const beforeHead = getHeadCommit(cwd);
  execFileSync('git', ['pull'], { cwd, stdio: 'inherit' });
  const afterHead = getHeadCommit(cwd);

  let dataChanged: boolean;
  if (!beforeHead && !afterHead) {
    dataChanged = false;
  } else if (!beforeHead || !afterHead) {
    dataChanged = true;
  } else if (beforeHead === afterHead) {
    dataChanged = false;
  } else {
    const diff = spawnSync('git', ['diff', '--quiet', beforeHead, afterHead, '--', 'data/'], { cwd });
    // status 0 means no changes in data/; status 1 or any error falls back to reindex for safety.
    dataChanged = diff.error ? true : diff.status !== 0;
  }

  return { beforeHead, afterHead, dataChanged };
}

export async function pullVaultWithReindex(options: PullWithReindexOptions): Promise<PullWithReindexResult> {
  const log = options.log ?? console.log;
  const { dataChanged } = pullVaultData(options.vaultRoot);
  const dbHealthy = isVaultDbHealthy(options.dbPath);

  if (!dataChanged && dbHealthy) {
    log(pc.green('✓ No new content, skipping re-index.'));
    return { reindexed: false, reason: 'up_to_date' };
  }

  if (!dataChanged && !dbHealthy) {
    log(pc.yellow('⚠ Local vault.db is missing or unhealthy, forcing re-index...'));
  }

  await options.reindex();
  log(pc.green('✓ Pull and re-index completed successfully!'));
  return {
    reindexed: true,
    reason: dataChanged ? 'data_changed' : 'db_unhealthy',
  };
}

export function pushVaultData(cwd: string, message: string): void {
  execFileSync('git', ['add', '-A', '--', 'data/'], { cwd, stdio: 'inherit' });
  const diff = spawnSync('git', ['diff', '--cached', '--quiet', '--', 'data/'], { cwd, stdio: 'inherit' });
  if (diff.error) throw diff.error;
  if (diff.status === 1) {
    execFileSync('git', ['commit', '--only', '-m', message, '--', 'data/'], { cwd, stdio: 'inherit' });
  } else if (diff.status !== 0) {
    throw new Error(`Cannot check staged vault data (git diff: ${diff.status ?? diff.signal}).`);
  }
  // A previous push may have failed after its local commit succeeded.
  execFileSync('git', ['push'], { cwd, stdio: 'inherit' });
}
