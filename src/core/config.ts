import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeJsonAtomic } from './atomic-json.js';

export interface VaultConfig {
  dataRepo?: string;
  updatedAt?: string;
}

export function getConfigDir(): string {
  const xdgConfigHome = process.env.XDG_CONFIG_HOME?.trim();
  const base = xdgConfigHome ? path.resolve(xdgConfigHome) : path.join(os.homedir(), '.config');
  return path.join(base, 'agent-vault');
}

export function getConfigPath(): string {
  return path.join(getConfigDir(), 'config.json');
}

export function readConfig(): VaultConfig {
  const configPath = getConfigPath();
  if (!fs.existsSync(configPath)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const config: VaultConfig = {};
    if (typeof parsed.dataRepo === 'string' && parsed.dataRepo.trim()) {
      config.dataRepo = parsed.dataRepo.trim();
    }
    if (typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()) {
      config.updatedAt = parsed.updatedAt.trim();
    }
    return config;
  } catch {
    return {};
  }
}

export function writeConfig(config: VaultConfig): string {
  const configDir = getConfigDir();
  fs.mkdirSync(configDir, { recursive: true });
  const configPath = getConfigPath();
  writeJsonAtomic(configPath, {
    ...config,
    updatedAt: new Date().toISOString(),
  });
  return configPath;
}

export function getConfiguredVaultRoot(): string | undefined {
  const config = readConfig();
  if (!config.dataRepo) {
    return undefined;
  }
  const resolved = path.resolve(expandHome(config.dataRepo));
  return fs.existsSync(resolved) ? resolved : undefined;
}

export function expandHome(inputPath: string): string {
  if (inputPath === '~') {
    return os.homedir();
  }
  if (inputPath.startsWith('~/') || inputPath.startsWith('~\\')) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}
