import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { pullVaultWithReindex, pushVaultData } from '../src/cli/git-sync.js';
import { VaultDB, isVaultDbHealthy } from '../src/core/db.js';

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

function setupPullFixture(t: test.TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-pull-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const remote = path.join(root, 'remote.git');
  const upstream = path.join(root, 'upstream');
  const local = path.join(root, 'local');
  const noHooks = path.join(root, 'no-hooks');

  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

  execFileSync('git', ['init', '--bare', '-q', remote]);
  execFileSync('git', ['clone', '-q', remote, upstream]);
  git(upstream, 'checkout', '-b', 'main');
  git(upstream, 'config', 'user.name', 'Vault Test');
  git(upstream, 'config', 'user.email', 'test@example.invalid');
  git(upstream, 'config', 'commit.gpgsign', 'false');
  git(upstream, 'config', 'core.hooksPath', noHooks);

  fs.mkdirSync(path.join(upstream, 'data', 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(upstream, 'data', 'sessions', 'init.json'), '{}');
  fs.writeFileSync(path.join(upstream, 'README.md'), 'init\n');
  git(upstream, 'add', '.');
  git(upstream, 'commit', '-q', '-m', 'initial commit');
  git(upstream, 'push', '-q', '-u', 'origin', 'main');

  execFileSync('git', ['clone', '-q', '-b', 'main', remote, local]);
  git(local, 'config', 'user.name', 'Vault Test');
  git(local, 'config', 'user.email', 'test@example.invalid');
  git(local, 'config', 'commit.gpgsign', 'false');
  git(local, 'config', 'core.hooksPath', noHooks);

  const dbPath = path.join(local, '.cache', 'vault.db');
  const db = new VaultDB(dbPath);
  db.close();

  return {
    upstream,
    local,
    dbPath,
    commitUpstream(relPath: string, content: string, message: string) {
      const fullPath = path.join(upstream, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, content);
      git(upstream, 'add', relPath);
      git(upstream, 'commit', '-q', '-m', message);
      git(upstream, 'push', '-q', 'origin', 'main');
    },
  };
}

test('pull skips reindex when HEAD is unchanged and vault.db is healthy', async t => {
  const { local, dbPath } = setupPullFixture(t);
  let reindexCount = 0;
  const logs: string[] = [];

  const result = await pullVaultWithReindex({
    vaultRoot: local,
    dbPath,
    reindex: async () => { reindexCount++; },
    log: msg => logs.push(msg),
  });

  assert.deepEqual(result, { reindexed: false, reason: 'up_to_date' });
  assert.equal(reindexCount, 0);
  assert.ok(logs.some(msg => msg.includes('No new content, skipping re-index')));
});

test('pull skips reindex when pulled commits do not touch data/ and vault.db is healthy', async t => {
  const { local, dbPath, commitUpstream } = setupPullFixture(t);
  commitUpstream('README.md', 'updated docs\n', 'docs only');

  let reindexCount = 0;
  const logs: string[] = [];
  const result = await pullVaultWithReindex({
    vaultRoot: local,
    dbPath,
    reindex: async () => { reindexCount++; },
    log: msg => logs.push(msg),
  });

  assert.deepEqual(result, { reindexed: false, reason: 'up_to_date' });
  assert.equal(reindexCount, 0);
  assert.ok(logs.some(msg => msg.includes('No new content, skipping re-index')));
});

test('pull runs reindex when pulled commits modify data/', async t => {
  const { local, dbPath, commitUpstream } = setupPullFixture(t);
  commitUpstream('data/sessions/new.json', '{"id":"new"}', 'add session');

  let reindexCount = 0;
  const logs: string[] = [];
  const result = await pullVaultWithReindex({
    vaultRoot: local,
    dbPath,
    reindex: async () => { reindexCount++; },
    log: msg => logs.push(msg),
  });

  assert.deepEqual(result, { reindexed: true, reason: 'data_changed' });
  assert.equal(reindexCount, 1);
  assert.ok(logs.some(msg => msg.includes('Pull and re-index completed successfully')));
});

test('pull forces reindex when vault.db is missing even if data/ is unchanged', async t => {
  const { local, dbPath } = setupPullFixture(t);
  fs.rmSync(dbPath, { force: true });

  let reindexCount = 0;
  const result = await pullVaultWithReindex({
    vaultRoot: local,
    dbPath,
    reindex: async () => { reindexCount++; },
    log: () => {},
  });

  assert.deepEqual(result, { reindexed: true, reason: 'db_unhealthy' });
  assert.equal(reindexCount, 1);
});

test('pull forces reindex when vault.db is corrupted or missing schema tables', async t => {
  const { local, dbPath } = setupPullFixture(t);

  // Case 1: invalid SQLite bytes
  fs.writeFileSync(dbPath, 'not a valid sqlite database');
  assert.equal(isVaultDbHealthy(dbPath), false);

  let reindexCount = 0;
  const corruptResult = await pullVaultWithReindex({
    vaultRoot: local,
    dbPath,
    reindex: async () => { reindexCount++; },
    log: () => {},
  });
  assert.deepEqual(corruptResult, { reindexed: true, reason: 'db_unhealthy' });
  assert.equal(reindexCount, 1);

  // Case 2: valid SQLite file missing required tables
  fs.rmSync(dbPath, { force: true });
  const emptySqlite = new Database(dbPath);
  emptySqlite.exec('CREATE TABLE unrelated (id INTEGER PRIMARY KEY);');
  emptySqlite.close();
  assert.equal(isVaultDbHealthy(dbPath), false);

  const missingSchemaResult = await pullVaultWithReindex({
    vaultRoot: local,
    dbPath,
    reindex: async () => { reindexCount++; },
    log: () => {},
  });
  assert.deepEqual(missingSchemaResult, { reindexed: true, reason: 'db_unhealthy' });
  assert.equal(reindexCount, 2);
});
