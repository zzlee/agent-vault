import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getConfigPath, readConfig, writeConfig } from '../src/core/config.js';
import { getVaultRoot } from '../src/core/paths.js';
import { ALL_AGENTS, handleInit, handleRepo } from '../src/cli/setup.js';

describe('global config, init, and repo commands', () => {
  let tmpRoot: string;
  let originalXdgConfig: string | undefined;
  let originalVaultDir: string | undefined;
  let originalCwd: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-vault-setup-test-'));
    originalXdgConfig = process.env.XDG_CONFIG_HOME;
    originalVaultDir = process.env.AGENT_VAULT_DIR;
    originalCwd = process.cwd();

    process.env.XDG_CONFIG_HOME = path.join(tmpRoot, 'xdg-config');
    delete process.env.AGENT_VAULT_DIR;
  });

  afterEach(() => {
    process.chdir(originalCwd);
    if (originalXdgConfig === undefined) {
      delete process.env.XDG_CONFIG_HOME;
    } else {
      process.env.XDG_CONFIG_HOME = originalXdgConfig;
    }
    if (originalVaultDir === undefined) {
      delete process.env.AGENT_VAULT_DIR;
    } else {
      process.env.AGENT_VAULT_DIR = originalVaultDir;
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('reads empty config when missing and persists dataRepo atomically', () => {
    assert.deepEqual(readConfig(), {});
    const targetRepo = path.join(tmpRoot, 'my-vault');
    fs.mkdirSync(targetRepo, { recursive: true });

    const writtenPath = writeConfig({ dataRepo: targetRepo });
    assert.equal(writtenPath, getConfigPath());
    assert.equal(readConfig().dataRepo, targetRepo);
    assert.ok(readConfig().updatedAt);
  });

  it('resolves AGENT_VAULT_DIR > cwd vault > global config > package root', () => {
    const neutralCwd = path.join(tmpRoot, 'neutral');
    const configuredVault = path.join(tmpRoot, 'configured-vault');
    const cwdVault = path.join(tmpRoot, 'cwd-vault');
    const envVault = path.join(tmpRoot, 'env-vault');

    fs.mkdirSync(neutralCwd, { recursive: true });
    fs.mkdirSync(configuredVault, { recursive: true });
    fs.mkdirSync(path.join(cwdVault, 'data', 'sessions'), { recursive: true });
    fs.mkdirSync(envVault, { recursive: true });

    writeConfig({ dataRepo: configuredVault });

    // 1. Neutral cwd -> uses global config
    process.chdir(neutralCwd);
    assert.equal(getVaultRoot(), configuredVault);

    // 2. Cwd vault -> takes precedence over global config
    process.chdir(cwdVault);
    assert.equal(getVaultRoot(), cwdVault);

    // 3. AGENT_VAULT_DIR -> takes precedence over cwd vault and global config
    process.env.AGENT_VAULT_DIR = envVault;
    assert.equal(getVaultRoot(), envVault);
  });

  it('init creates standard repo with all agents including codex and updates config', async () => {
    const newVault = path.join(tmpRoot, 'agent-vault-data');
    const neutralCwd = path.join(tmpRoot, 'neutral');
    fs.mkdirSync(neutralCwd, { recursive: true });
    process.chdir(neutralCwd);

    await handleInit(newVault, { git: false, reindex: true });

    assert.ok(fs.existsSync(path.join(newVault, '.agentvault')));
    assert.ok(fs.existsSync(path.join(newVault, '.gitignore')));
    assert.ok(fs.existsSync(path.join(newVault, 'package.json')));
    assert.ok(fs.existsSync(path.join(newVault, 'README.md')));
    assert.ok(fs.existsSync(path.join(newVault, 'scripts', 'setup.sh')));
    assert.ok(fs.existsSync(path.join(newVault, '.cache', 'vault.db')));

    for (const agent of ALL_AGENTS) {
      assert.ok(fs.existsSync(path.join(newVault, 'data', 'sessions', agent, '.gitkeep')));
    }

    assert.equal(readConfig().dataRepo, newVault);
    assert.equal(getVaultRoot(), newVault);
  });

  it('init --migrate copies sessions from source vault', async () => {
    const sourceVault = path.join(tmpRoot, 'source-vault');
    const targetVault = path.join(tmpRoot, 'target-vault');
    const sessionDir = path.join(sourceVault, 'data', 'sessions', 'codex');
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, 'codex_test_1.json'), JSON.stringify({
      schema_version: '1.0',
      id: 'codex_test_1',
      agent: 'codex',
      machine: { id: 'm1', name: 'm1', hostname: 'h1', platform: 'linux' },
      session: {
        native_id: '1',
        title: 'Test migration',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      messages: [],
    }), 'utf-8');

    process.env.AGENT_VAULT_DIR = sourceVault;
    await handleInit(targetVault, { migrate: true, git: false, reindex: false });

    assert.ok(fs.existsSync(path.join(targetVault, 'data', 'sessions', 'codex', 'codex_test_1.json')));
    assert.equal(readConfig().dataRepo, targetVault);
  });

  it('repo command updates dataRepo and rejects non-existent paths', () => {
    const existingVault = path.join(tmpRoot, 'existing-vault');
    fs.mkdirSync(path.join(existingVault, 'data', 'sessions'), { recursive: true });

    handleRepo(existingVault);
    assert.equal(readConfig().dataRepo, existingVault);

    assert.throws(() => handleRepo(path.join(tmpRoot, 'does-not-exist')), /Directory does not exist/);
  });
});
