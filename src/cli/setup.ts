import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import pc from 'picocolors';
import { expandHome, getConfigPath, readConfig, writeConfig } from '../core/config.js';
import { getDataDir, getPackageRoot, getVaultRoot } from '../core/paths.js';
import { VaultDB } from '../core/db.js';
import { Indexer } from '../core/indexer.js';

export const ALL_AGENTS = ['pi', 'opencode', 'agy', 'freebuff', 'hermes', 'codex'] as const;
const INSTALL_SCRIPT_URL = 'https://raw.githubusercontent.com/zzlee/agent-vault/main/install.sh';

export interface InitOptions {
  remote?: string;
  name?: string;
  migrate?: boolean;
  git?: boolean;
  reindex?: boolean;
}

export interface UpdateOptions {
  ref?: string;
  version?: string;
}

function buildGitignore(): string {
  return `# Local query cache & SQLite database files (rebuilt locally, never tracked)
.cache/
*.db
*.db-shm
*.db-wal
*.sqlite
*.sqlite3

# Node modules (if any)
node_modules/

# Logs
logs/
*.log

# Environment & credentials
.env
.env.local
.env.*.local

# Operating System files
.DS_Store
Thumbs.db
`;
}

function buildDataPackageJson(): string {
  return JSON.stringify(
    {
      name: 'agent-vault-data',
      version: '1.0.0',
      description: 'Cross-machine conversation history data vault for AI coding agents',
      private: true,
      type: 'module',
      scripts: {
        sync: 'agent-vault sync',
        'sync:dry': 'agent-vault sync --dry-run',
        search: 'agent-vault search',
        list: 'agent-vault list',
        show: 'agent-vault show',
        push: 'agent-vault push',
        pull: 'agent-vault pull',
        reindex: 'agent-vault reindex',
        stats: 'agent-vault stats',
        doctor: 'agent-vault doctor',
        serve: 'agent-vault serve',
        setup: './scripts/setup.sh',
      },
    },
    null,
    2,
  ) + '\n';
}

function buildSetupScript(): string {
  return `#!/usr/bin/env bash
set -e

echo "--------------------------------------------------------"
echo "Initializing agent-vault-data on this machine..."
echo "--------------------------------------------------------"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 20) is required."
  exit 1
fi

if ! command -v agent-vault >/dev/null 2>&1; then
  echo "Warning: 'agent-vault' CLI command was not found."
  echo "Install it via:"
  echo "  curl -fsSL ${INSTALL_SCRIPT_URL} | sh"
  exit 1
fi

mkdir -p .cache
echo "Pointing agent-vault to this data repository..."
agent-vault repo "$(pwd)"

echo "Building local SQLite FTS5 index..."
agent-vault reindex

echo "Setup complete! You can now run:"
echo "  agent-vault sync      # Ingest new chats from this machine"
echo "  agent-vault list      # List sessions"
echo "  agent-vault search \\"<keyword>\\""
echo "--------------------------------------------------------"
`;
}

function buildReadme(repoName: string, remoteUrl?: string): string {
  const cloneUrl = remoteUrl || 'https://github.com/<your-user>/agent-vault-data.git';
  return `# ${repoName}

Private cross-machine conversation history data vault for AI coding agents (**pi**, **opencode**, **agy**, **freebuff**, **hermes**, and **codex**), managed by [agent-vault](https://github.com/zzlee/agent-vault).

---

## Architecture & Storage Design

1. **Git-Tracked Canonical Data Layer (\`data/sessions/\`)**:
   - Formatted as standardized JSON files: \`data/sessions/<agent>/<session_id>.json\`.
   - Partitioned by agent and machine identifier to prevent Git merge conflicts.
   - Automatically sanitized (API keys and credentials redacted).
2. **Local Query Layer (\`.cache/vault.db\`)**:
   - High-performance SQLite database with Full-Text Search (FTS5).
   - Rebuilt automatically on-demand and excluded from Git.

---

## Quick Start

\`\`\`bash
# 1. Ingest local conversation histories
agent-vault sync

# 2. Search messages across all machines and agents
agent-vault search "<query>"

# 3. List recent sessions
agent-vault list

# 4. Push newly synced sessions to remote repository
agent-vault push

# 5. Pull updates from other machines and rebuild local index
agent-vault pull
\`\`\`

---

## Setup on a Newly Cloned Machine

\`\`\`bash
git clone ${cloneUrl}
cd agent-vault-data
./scripts/setup.sh
agent-vault sync
\`\`\`
`;
}

function writeFileIfMissing(filePath: string, content: string, mode?: number): void {
  if (fs.existsSync(filePath)) {
    return;
  }
  fs.writeFileSync(filePath, content, 'utf-8');
  if (mode !== undefined) {
    fs.chmodSync(filePath, mode);
  }
}

export async function handleInit(targetDir?: string, options: InitOptions = {}): Promise<void> {
  const resolvedTarget = path.resolve(expandHome(targetDir || path.join(os.homedir(), 'agent-vault-data')));
  const repoName = options.name?.trim() || path.basename(resolvedTarget);
  const migrate = options.migrate === true;
  const initGit = options.git !== false;
  const runReindex = options.reindex !== false;

  // Resolve source data dir before changing global config
  const sourceDataDir = getDataDir();
  const targetDataDir = path.join(resolvedTarget, 'data', 'sessions');

  console.log(pc.bold(pc.cyan('Initializing agent-vault data repository')));
  console.log(`  Target:  ${resolvedTarget}`);
  console.log(`  Name:    ${repoName}`);
  if (options.remote) {
    console.log(`  Remote:  ${options.remote}`);
  }
  console.log(`  Migrate: ${migrate ? 'yes' : 'no'}`);

  // 1. Create directory skeleton
  for (const agent of ALL_AGENTS) {
    const agentDir = path.join(targetDataDir, agent);
    fs.mkdirSync(agentDir, { recursive: true });
    const gitkeep = path.join(agentDir, '.gitkeep');
    if (!fs.existsSync(gitkeep)) {
      fs.writeFileSync(gitkeep, '', 'utf-8');
    }
  }
  fs.mkdirSync(path.join(resolvedTarget, '.cache'), { recursive: true });
  fs.mkdirSync(path.join(resolvedTarget, 'scripts'), { recursive: true });

  // 2. Optionally migrate existing sessions
  let migratedCount = 0;
  if (migrate && fs.existsSync(sourceDataDir) && path.resolve(sourceDataDir) !== path.resolve(targetDataDir)) {
    console.log(pc.dim('\nMigrating existing sessions...'));
    for (const agent of ALL_AGENTS) {
      const srcAgentDir = path.join(sourceDataDir, agent);
      const dstAgentDir = path.join(targetDataDir, agent);
      if (!fs.existsSync(srcAgentDir)) {
        continue;
      }
      const files = fs.readdirSync(srcAgentDir).filter((f) => f.endsWith('.json'));
      for (const file of files) {
        fs.copyFileSync(path.join(srcAgentDir, file), path.join(dstAgentDir, file));
        migratedCount++;
      }
      if (files.length > 0) {
        console.log(`  - ${pc.cyan(agent)}: migrated ${files.length} session(s)`);
      }
    }
    console.log(pc.green(`  Total migrated: ${migratedCount}`));
  }

  // 3. Write standard repository files (preserving existing ones)
  const markerPath = path.join(resolvedTarget, '.agentvault');
  writeFileIfMissing(
    markerPath,
    JSON.stringify(
      {
        schema_version: '1.0',
        repository: repoName,
        created_at: new Date().toISOString(),
        initial_machine: os.hostname(),
      },
      null,
      2,
    ) + '\n',
  );
  writeFileIfMissing(path.join(resolvedTarget, '.gitignore'), buildGitignore());
  writeFileIfMissing(path.join(resolvedTarget, 'package.json'), buildDataPackageJson());
  writeFileIfMissing(path.join(resolvedTarget, 'scripts', 'setup.sh'), buildSetupScript(), 0o755);
  writeFileIfMissing(path.join(resolvedTarget, 'README.md'), buildReadme(repoName, options.remote));

  // 4. Initialize Git repository
  if (initGit) {
    try {
      const gitDir = path.join(resolvedTarget, '.git');
      if (!fs.existsSync(gitDir)) {
        execFileSync('git', ['init', '-b', 'main'], { cwd: resolvedTarget, stdio: 'pipe' });
        console.log(pc.green('\nInitialized Git repository on branch main.'));
      } else {
        console.log(pc.dim('\nGit repository already initialized.'));
      }

      if (options.remote) {
        const remotes = execFileSync('git', ['remote'], { cwd: resolvedTarget, encoding: 'utf-8' })
          .split(/\r?\n/)
          .map((r) => r.trim())
          .filter(Boolean);
        if (remotes.includes('origin')) {
          execFileSync('git', ['remote', 'set-url', 'origin', options.remote], { cwd: resolvedTarget, stdio: 'pipe' });
        } else {
          execFileSync('git', ['remote', 'add', 'origin', options.remote], { cwd: resolvedTarget, stdio: 'pipe' });
        }
        console.log(pc.green(`Set remote origin -> ${options.remote}`));
      }

      execFileSync('git', ['add', '.'], { cwd: resolvedTarget, stdio: 'pipe' });
      const status = execFileSync('git', ['status', '--porcelain'], { cwd: resolvedTarget, encoding: 'utf-8' }).trim();
      if (status) {
        const msg =
          migratedCount > 0
            ? `feat(vault): initialize data repository and migrate ${migratedCount} conversation sessions`
            : 'feat(vault): initialize empty conversation data repository';
        execFileSync('git', ['commit', '-m', msg], { cwd: resolvedTarget, stdio: 'pipe' });
        console.log(pc.green('Created initial Git commit.'));
      }
    } catch (error) {
      console.log(pc.yellow(`Warning: Git initialization skipped or failed: ${error instanceof Error ? error.message : String(error)}`));
    }
  }

  // 5. Point global agent-vault config to the new repository
  const config = readConfig();
  const configPath = writeConfig({ ...config, dataRepo: resolvedTarget });
  console.log(pc.green(`\nConfigured data repository in ${configPath}`));
  console.log(`  dataRepo: ${pc.cyan(resolvedTarget)}`);

  // 6. Build local SQLite FTS5 index in the new repository
  if (runReindex) {
    const dbPath = path.join(resolvedTarget, '.cache', 'vault.db');
    const db = new VaultDB(dbPath);
    try {
      const indexer = new Indexer(db, targetDataDir);
      const result = await indexer.reindexAll();
      console.log(pc.green(`Indexed ${result.indexedCount} session(s) into ${dbPath}`));
    } finally {
      db.close();
    }
  }

  console.log(pc.bold(pc.green('\nDone! Your agent-vault data repository is ready.')));
  console.log(`  Location: ${pc.cyan(resolvedTarget)}`);
  if (options.remote) {
    console.log(`  Push to remote: ${pc.dim(`cd ${resolvedTarget} && git push -u origin main`)}`);
  }
  console.log(`  Sync sessions:  ${pc.dim('agent-vault sync')}`);
}

export function handleRepo(repoPath?: string): void {
  const configPath = getConfigPath();
  const config = readConfig();

  if (!repoPath) {
    const effectiveRoot = getVaultRoot();
    console.log(pc.bold('Agent Vault Data Repository Configuration'));
    console.log(`  Config file:     ${configPath}`);
    console.log(`  Configured repo: ${config.dataRepo ? pc.cyan(config.dataRepo) : pc.dim('(not set)')}`);
    console.log(`  Effective root:  ${pc.green(effectiveRoot)}`);
    if (process.env.AGENT_VAULT_DIR) {
      console.log(`  AGENT_VAULT_DIR: ${pc.yellow(process.env.AGENT_VAULT_DIR)} ${pc.dim('(overrides config)')}`);
    }
    return;
  }

  const resolved = path.resolve(expandHome(repoPath));
  if (!fs.existsSync(resolved)) {
    throw new Error(`Directory does not exist: ${resolved}\nRun "agent-vault init ${resolved}" to create it.`);
  }
  if (!fs.statSync(resolved).isDirectory()) {
    throw new Error(`Path is not a directory: ${resolved}`);
  }

  const hasMarker = fs.existsSync(path.join(resolved, '.agentvault'));
  const hasDataSessions = fs.existsSync(path.join(resolved, 'data', 'sessions'));
  if (!hasMarker && !hasDataSessions) {
    console.log(
      pc.yellow(
        `Warning: ${resolved} does not contain .agentvault or data/sessions yet.\n` +
          `         If this is a new vault, consider running "agent-vault init ${resolved}".`,
      ),
    );
  }

  writeConfig({ ...config, dataRepo: resolved });
  console.log(pc.green(`Updated agent-vault data repository to: ${resolved}`));
  console.log(`  Config file: ${pc.dim(configPath)}`);

  const effectiveRoot = getVaultRoot();
  if (path.resolve(effectiveRoot) !== resolved) {
    console.log(
      pc.yellow(
        `Note: Effective vault root in this shell/directory is currently ${effectiveRoot}\n` +
          `      (AGENT_VAULT_DIR or current directory takes precedence over global config).`,
      ),
    );
  }
}

export function handleUpdate(options: UpdateOptions = {}): void {
  const packageRoot = getPackageRoot();
  const xdgDataHome = process.env.XDG_DATA_HOME?.trim() || path.join(os.homedir(), '.local', 'share');
  const defaultInstallAppDir = path.resolve(process.env.AGENT_VAULT_HOME || path.join(xdgDataHome, 'agent-vault'), 'app');

  const isStandaloneInstall = path.resolve(packageRoot) === defaultInstallAppDir;
  const isGitCheckout = fs.existsSync(path.join(packageRoot, '.git'));

  if (isGitCheckout && !isStandaloneInstall) {
    console.log(pc.yellow('agent-vault appears to be running from a local Git checkout:'));
    console.log(`  ${packageRoot}`);
    console.log('\nTo update this development checkout, run:');
    console.log(`  ${pc.cyan(`cd ${packageRoot} && git pull --ff-only && npm install && npm run build && npm link`)}`);
    console.log('\nOr to install/update the standalone release in ~/.local/share/agent-vault, run:');
    console.log(`  ${pc.cyan(`curl -fsSL ${INSTALL_SCRIPT_URL} | sh`)}`);
    return;
  }

  console.log(pc.bold(pc.cyan('Updating agent-vault...')));
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (options.ref) {
    env.AGENT_VAULT_REF = options.ref;
  }
  if (options.version) {
    env.AGENT_VAULT_VERSION = options.version;
  }

  const command = `curl -fsSL ${INSTALL_SCRIPT_URL} | sh`;
  const result = spawnSync('sh', ['-c', command], {
    stdio: 'inherit',
    env,
  });

  if (result.error) {
    throw new Error(`Failed to execute update command: ${result.error.message}`);
  }
  if (typeof result.status === 'number' && result.status !== 0) {
    throw new Error(`Update failed with exit code ${result.status}`);
  }
}
