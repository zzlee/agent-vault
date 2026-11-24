import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VaultDB } from '../src/core/db.js';
import { Syncer } from '../src/core/syncer.js';
import { LifecycleManager } from '../src/core/lifecycle.js';
import { PiAdapter } from '../src/adapters/pi.js';
import { inspectArchiveConflicts } from '../src/core/archive-conflicts.js';
import type { CollectOptions } from '../src/adapters/base.js';
import type { NormalizedSession } from '../src/core/types.js';

it('sync keeps an archive out of the active index until explicitly restored', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-sync-'));
  const db = new VaultDB(path.join(root, 'vault.db'));
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const dataDir = path.join(root, 'sessions');
  const syncer = new Syncer(db, dataDir);
  const manager = new LifecycleManager(db, dataDir);
  const session: NormalizedSession = {
    schema_version: '1.0', id: 'pi_test_id', agent: 'pi',
    machine: { id: 'test', name: 'test', hostname: 'test', platform: 'linux' },
    session: { native_id: 'id', title: 'old', created_at: '2025-01-01', updated_at: '2025-01-01' },
    messages: [{ id: '1', role: 'user', content: 'old' }],
  };
  t.mock.method(PiAdapter.prototype, 'isAvailable', () => true);
  t.mock.method(PiAdapter.prototype, 'collect', async (options: CollectOptions) => {
    const meta = options.existingSessions?.get(session.id);
    if (!options.force && meta?.updatedAt === session.session.updated_at) {
      return [{ ...session, messages: new Array(meta.messageCount) }];
    }
    return [session];
  });

  const agent = 'pi';
  const active = path.join(dataDir, agent, `${session.id}.json`);
  const archived = path.join(root, 'archive', agent, `${session.id}.json`);
  const rename = t.mock.method(fs, 'renameSync', () => { throw new Error('sync rename failed'); });
  await assert.rejects(syncer.sync({ agent }), /sync rename failed/);
  assert.equal(fs.existsSync(active), false);
  assert.equal(db.getSession(session.id), null);
  assert.deepEqual(fs.readdirSync(path.dirname(active)), []);
  rename.mock.restore();
  await syncer.sync({ agent });
  await manager.archive({ sessionId: session.id });
  const original = fs.readFileSync(archived, 'utf8');
  assert.equal((await syncer.sync({ agent })).totalUnchangedSessions, 1);
  assert.equal(fs.readFileSync(archived, 'utf8'), original);
  session.session.updated_at = '2025-02-01';
  session.messages.push({ id: '2', role: 'assistant', content: 'new' });
  const preview = await syncer.sync({ agent, dryRun: true });
  assert.equal(preview.totalUpdatedSessions, 1);
  assert.equal(preview.totalNewMessages, 1);
  assert.equal(fs.readFileSync(archived, 'utf8'), original);
  assert.equal((await syncer.sync({ agent })).addedOrUpdated, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(archived, 'utf8')), session);
  await syncer.sync({ agent, force: true });
  assert.equal(fs.existsSync(active), false);
  assert.equal(db.getSession(session.id), null);
  await manager.unarchive('test_id');
  assert.equal(db.getSession(session.id)?.messages.length, 2);
  assert.equal((await syncer.sync({ agent })).totalUnchangedSessions, 1);
});

it('skips duplicate IDs even on forced sync; cleanup touches only identical copies', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-conflicts-'));
  const db = new VaultDB(path.join(root, 'test.db'));
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const active = path.join(root, 'sessions'), archive = path.join(root, 'archive');
  const make = (id: string, content: string): NormalizedSession => ({
    schema_version: '1.0', id, agent: 'pi', machine: { id: 'm', name: 'm', platform: 'linux', hostname: 'm' },
    session: { native_id: id, title: id, created_at: '2025-01-01', updated_at: '2025-01-01' },
    messages: [{ id: '1', role: 'user', content }],
  });
  const file = (dir: string, id: string) => path.join(dir, 'pi', id + '.json');
  for (const dir of [active, archive]) {
    fs.mkdirSync(path.join(dir, 'pi'), { recursive: true });
    for (const id of ['identical', 'different']) {
      const session = make(id, id === 'identical' || dir === active ? 'one' : 'two');
      fs.writeFileSync(file(dir, id), JSON.stringify(session));
      if (dir === active) db.upsertSession(session);
    }
  }
  t.mock.method(PiAdapter.prototype, 'isAvailable', () => true);
  t.mock.method(PiAdapter.prototype, 'collect', async () => ['different', 'identical', 'new'].map(id => make(id, 'local')));
  const syncer = new Syncer(db, active, archive);
  for (const dryRun of [true, false]) {
    const r = await syncer.sync({ agent: 'pi', force: true, dryRun });
    assert.deepEqual(r.archiveConflicts, ['different', 'identical']);
    assert.equal(r.totalNewSessions, 1);
    assert.equal(!!db.getSession('new'), !dryRun);
  }
  assert.equal(inspectArchiveConflicts(active, archive).length, 2);
  assert.ok(fs.existsSync(file(active, 'identical')));
  inspectArchiveConflicts(active, archive, db);
  assert.equal(fs.existsSync(file(active, 'identical')), false);
  assert.equal(db.getSession('identical'), null);
  assert.equal(fs.readFileSync(file(archive, 'identical'), 'utf8'), JSON.stringify(make('identical', 'one')));
  assert.equal(fs.readFileSync(file(active, 'different'), 'utf8'), JSON.stringify(make('different', 'one')));
  assert.equal(fs.readFileSync(file(archive, 'different'), 'utf8'), JSON.stringify(make('different', 'two')));
  assert.equal(db.getSession('different')?.messages[0].content, 'one');
});
