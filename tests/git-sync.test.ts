import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pushVaultData } from '../src/cli/git-sync.js';

test('failed push can be retried with clean data and preserves unrelated staged files', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-push-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, 'repo');
  const remote = path.join(root, 'remote.git');
  fs.mkdirSync(repo);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Vault Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.hooksPath', path.join(root, 'no-hooks'));
  git('config', 'push.default', 'current');
  git('remote', 'add', 'origin', remote);
  fs.mkdirSync(path.join(repo, 'data'));
  fs.writeFileSync(path.join(repo, 'data/session.json'), '{}');
  fs.writeFileSync(path.join(repo, 'draft.txt'), 'unrelated');
  git('add', '--', 'draft.txt');

  assert.throws(() => pushVaultData(repo, 'sync data'));
  const commit = git('rev-parse', 'HEAD');
  assert.equal(git('ls-tree', '-r', '--name-only', 'HEAD'), 'data/session.json');
  assert.equal(git('diff', '--cached', '--name-only'), 'draft.txt');
  git('init', '--bare', '-q', remote);
  pushVaultData(repo, 'retry');
  assert.equal(git('--git-dir', remote, 'rev-parse', 'refs/heads/main'), commit);
  assert.equal(git('diff', '--cached', '--name-only'), 'draft.txt');
});
