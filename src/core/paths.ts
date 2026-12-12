import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getConfiguredVaultRoot } from './config.js';

export function getPackageRoot(): string {
  const currentFilePath = fileURLToPath(import.meta.url);
  // currentFilePath is in dist/core/paths.js or src/core/paths.ts -> go up 2 levels
  return path.resolve(path.dirname(currentFilePath), '..', '..');
}

/**
 * Resolves the agent-vault root directory reliably:
 * 1. AGENT_VAULT_DIR environment variable (if set)
 * 2. Current working directory if it is an agent-vault repository
 * 3. Global config file (~/.config/agent-vault/config.json -> dataRepo)
 * 4. The package installation directory (where bin/dist lives)
 */
export function getVaultRoot(): string {
  if (process.env.AGENT_VAULT_DIR && fs.existsSync(process.env.AGENT_VAULT_DIR)) {
    return path.resolve(process.env.AGENT_VAULT_DIR);
  }

  // Check current working directory and walk up to find a vault root:
  // 1. Has .agentvault marker
  // 2. Has data/sessions directory
  // 3. Has package.json with name === 'agent-vault' or 'agent-vault-data'
  let dir = process.cwd();
  while (dir && dir !== path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.agentvault'))) {
      return dir;
    }
    if (fs.existsSync(path.join(dir, 'data', 'sessions'))) {
      return dir;
    }
    const pkgFile = path.join(dir, 'package.json');
    if (fs.existsSync(pkgFile)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf-8'));
        if (pkg.name === 'agent-vault' || pkg.name === 'agent-vault-data') {
          return dir;
        }
      } catch {
        // ignore
      }
    }
    dir = path.dirname(dir);
  }

  // Global configured vault data repository
  const configuredRoot = getConfiguredVaultRoot();
  if (configuredRoot) {
    return configuredRoot;
  }

  // Fallback to the package's own root directory
  return getPackageRoot();
}

export function getDataDir(): string {
  return path.join(getVaultRoot(), 'data', 'sessions');
}

export function getArchiveDir(): string {
  return path.join(getVaultRoot(), 'data', 'archive');
}

export function getDbPath(): string {
  return path.join(getVaultRoot(), '.cache', 'vault.db');
}
