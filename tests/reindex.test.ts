import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { VaultDB } from '../src/core/db.js';
import { Indexer } from '../src/core/indexer.js';
import type { NormalizedSession } from '../src/core/types.js';

function session(id: string, msgId = 'first'): NormalizedSession {
  return {
    schema_version: '1.0', id, agent: 'pi',
    machine: { id: 'm', name: 'machine', hostname: 'host', platform: 'linux' },
    session: { native_id: id, title: id, created_at: '2026-01-01', updated_at: '2026-01-02' },
    messages: [{ id: msgId, role: 'user', content: `needle ${id}` }],
  };
}

describe('transactional reindex', () => {
  let tmp: string, data: string, db: VaultDB, indexer: Indexer;
  const put = (name: string, value: unknown) => fs.writeFileSync(path.join(data, name), JSON.stringify(value));
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-reindex-'));
    data = path.join(tmp, 'sessions');
    fs.mkdirSync(data);
    db = new VaultDB(path.join(tmp, 'vault.db'));
    db.upsertSession(session('old'));
    indexer = new Indexer(db, data);
  });
  afterEach(() => { db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  it('reports every bad file and commits zero rows, even after flushing a batch', async () => {
    put('a.json', session('new'));
    fs.writeFileSync(path.join(data, 'b.json'), '{');
    put('c.json', { ...session('c'), messages: [{ role: 'user', id: 'abc', content: {} }] });
    put('d.json', session('new'));
    const result = await indexer.reindexAll({ batchSize: 1 });
    assert.equal(result.errors, 3);
    assert.deepEqual(result.fileErrors.map(e => path.basename(e.filePath)), ['b.json', 'c.json', 'd.json']);
    assert.match(result.fileErrors[1].message, /messages\.0\.content/);
    assert.match(result.fileErrors[2].message, /a\.json/);
    assert.equal(result.indexedCount, 0);
    assert.equal(result.messageCount, 0);
    assert.deepEqual(db.search('needle').map(r => r.sessionId), ['old']);
  });

  it('names the failing file and rolls back a SQLite constraint failure', async () => {
    // Both message identifiers map to the same global SQLite key.
    put('a.json', session('a', 'b:c'));
    put('b.json', session('a:b', 'c'));
    await assert.rejects(indexer.reindexAll({ batchSize: 2 }), /b\.json.*UNIQUE/);
    assert.deepEqual(db.search('needle').map(r => r.sessionId), ['old']);
    assert.equal(db.getStats().totalMessages, 1);
  });

  it('replaces the index atomically for readers and reports committed counts', async () => {
    put('a.json', session('new'));
    put('b.json', { ...session('empty'), messages: [] });
    const reader = new VaultDB(path.join(tmp, 'vault.db'), { readonly: true });
    try {
      const checkOld = () => assert.deepEqual(reader.search('needle').map(r => r.sessionId), ['old']);
      const result = await indexer.reindexAll({ batchSize: 1, onProgress: checkOld });
      assert.deepEqual(result, { indexedCount: 2, messageCount: 1, errors: 0, fileErrors: [] });
      assert.deepEqual(reader.search('needle').map(r => r.sessionId), ['new']);
      assert.equal(reader.getStats().totalSessions, 2);
    } finally { reader.close(); }
  });

  it('distinguishes missing input from a valid empty directory', async () => {
    fs.rmdirSync(data);
    await assert.rejects(indexer.reindexAll(), /ENOENT/);
    assert.equal(db.search('needle').length, 1);
    fs.mkdirSync(data);
    assert.equal((await indexer.reindexAll()).errors, 0);
    assert.equal(db.getStats().totalSessions, 0);
    assert.deepEqual(db.search('needle'), []);
  });
});
