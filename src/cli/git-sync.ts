import { execFileSync, spawnSync } from 'node:child_process';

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
