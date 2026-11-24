import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import os from 'node:os';
import pc from 'picocolors';
import { VaultDB } from '../core/db.js';
import { Syncer } from '../core/syncer.js';
import { Indexer, type ReindexProgress } from '../core/indexer.js';
import type { AgentType } from '../core/types.js';
import {
  formatSessionList,
  formatSearchResults,
  formatSessionDetail,
  formatSyncDryRun,
} from './formatters.js';
import { formatSearchHtml } from './html-export.js';
import { getVaultRoot, getDataDir, getArchiveDir } from '../core/paths.js';
import { inspectArchiveConflicts } from '../core/archive-conflicts.js';
import { pushVaultData } from './git-sync.js';

export async function handleSync(options: { agent?: AgentType; dryRun?: boolean; force?: boolean } = {}): Promise<void> {
  const db = new VaultDB();
  const syncer = new Syncer(db);
  try {
    console.log(pc.cyan(options.dryRun
      ? '🔍 Analyzing local agent conversation histories (dry-run)...'
      : '🔄 Syncing conversation histories from local agents...'));
    const start = Date.now();
    const result = await syncer.sync(options);
    if (result.archiveConflicts.length) {
      console.warn(pc.yellow(`Skipped ${result.archiveConflicts.length} active/archive conflicts; both copies retained. ` +
        `Run agent-vault archive-conflicts to inspect them.`));
    }
    const duration = ((Date.now() - start) / 1000).toFixed(2);

    if (options.dryRun) {
      console.log(formatSyncDryRun(result));
      console.log(pc.dim(`\nDry run completed in ${duration}s.`));
      return;
    }
    const counts = Object.entries(result.agentCounts).map(([agent, count]) => `${agent}: ${count}`).join(', ');
    console.log(pc.green(`✓ Synced ${result.addedOrUpdated} sessions in ${duration}s (${counts})`));
  } finally {
    db.close();
  }
}

export function handleArchiveConflicts(options: { applyIdentical?: boolean }): void {
  const db = options.applyIdentical ? new VaultDB() : undefined;
  try {
    const conflicts = inspectArchiveConflicts(getDataDir(), getArchiveDir(), db);
    for (const { id, identical } of conflicts) {
      console.log(`${identical ? 'identical' : 'different'}\t${id}`);
    }
    const identical = conflicts.filter(c => c.identical).length;
    console.log(`${identical} identical (${db ? 'active copies removed' : 'preview only'}); ` +
      `${conflicts.length - identical} different (both copies retained).`);
  } finally {
    db?.close();
  }
}

export function handleList(options: { agent?: string; machine?: string; workspace?: string; limit?: string }): void {
  const db = new VaultDB();
  const limit = options.limit ? parseInt(options.limit, 10) : 25;

  const sessions = db.listSessions({
    agent: options.agent,
    machine: options.machine,
    workspace: options.workspace,
    limit,
  });

  console.log(formatSessionList(sessions));
  db.close();
}

export function handleSearch(
  query: string,
  options: { agent?: string; machine?: string; workspace?: string; role?: string; limit?: string; since?: string; until?: string; html?: string }
): void {
  const db = new VaultDB();
  const limit = options.limit ? parseInt(options.limit, 10) : 20;

  const results = db.search(query, {
    agent: options.agent,
    machine: options.machine,
    workspace: options.workspace,
    role: options.role,
    limit,
    since: options.since,
    until: options.until,
  });

  if (options.html) {
    const htmlContent = formatSearchHtml(results, query);
    fs.writeFileSync(options.html, htmlContent, 'utf-8');
    console.log(pc.green(`✓ Exported ${results.length} search results to ${options.html}`));
  } else {
    console.log(formatSearchResults(results));
  }
  db.close();
}

export function handleShow(
  id: string,
  options: { json?: boolean; export?: string; role?: string; noTools?: boolean }
): void {
  const db = new VaultDB();
  const sessionData = db.getSession(id, {
    role: options.role,
    noTools: options.noTools,
  });

  if (!sessionData) {
    console.error(pc.red(`Error: Session with id "${id}" not found.`));
    db.close();
    process.exit(1);
  }

  if (options.json) {
    console.log(JSON.stringify(sessionData, null, 2));
    db.close();
    return;
  }

  if (options.export) {
    let out = `# ${sessionData.session.title}\n\n`;
    out += `- **ID:** \`${sessionData.session.id}\`\n`;
    out += `- **Agent:** \`${sessionData.session.agent}\`\n`;
    out += `- **Machine:** \`${sessionData.session.machineName} (${sessionData.session.machineId})\`\n`;
    out += `- **Workspace:** \`${sessionData.session.workspace || 'N/A'}\`\n`;
    out += `- **Created:** ${sessionData.session.createdAt}\n`;
    out += `- **Updated:** ${sessionData.session.updatedAt}\n\n---\n\n`;

    for (const msg of sessionData.messages) {
      out += `### [${msg.role.toUpperCase()}] ${msg.timestamp ? `_(${msg.timestamp})_` : ''}\n\n`;
      out += `${msg.content}\n\n---\n\n`;
    }

    if (options.export === 'md' || options.export === 'markdown') {
      console.log(out);
    } else {
      fs.writeFileSync(options.export, out, 'utf-8');
      console.log(pc.green(`✓ Exported session to ${options.export}`));
    }
    db.close();
    return;
  }

  console.log(formatSessionDetail(sessionData.session, sessionData.messages));
  db.close();
}

export async function handleReindex(): Promise<void> {
  const db = new VaultDB();
  const indexer = new Indexer(db);

  console.log(pc.cyan('⚡ Re-indexing all stored sessions from data/sessions/ into SQLite FTS5...'));
  const start = Date.now();

  const isTty = process.stdout.isTTY;
  let lastLoggedPercent = -1;

  const renderProgress = (progress: ReindexProgress) => {
    const { current, total, messageCount, session } = progress;
    const percent = Math.min(100, Math.floor((current / total) * 100));
    const elapsedSec = (Date.now() - start) / 1000;
    const speed = elapsedSec > 0 ? (current / elapsedSec).toFixed(0) : '0';

    if (isTty) {
      const barWidth = 28;
      const completed = Math.round((barWidth * current) / total);
      const bar =
        '='.repeat(Math.max(0, completed - 1)) +
        (completed > 0 && completed < barWidth ? '>' : completed === barWidth ? '=' : '') +
        ' '.repeat(Math.max(0, barWidth - completed));

      const agentTag = session?.agent ? ` [${session.agent}]` : '';
      process.stdout.write(
        `\r[${pc.cyan(bar)}] ${pc.bold(`${percent}%`)} (${current}/${total} sessions) | ${pc.dim(`${messageCount.toLocaleString()} msgs`)} | ${pc.yellow(`${speed} sess/s`)}${pc.dim(agentTag)}\x1b[K`
      );
    } else {
      if (percent % 10 === 0 && percent !== lastLoggedPercent) {
        lastLoggedPercent = percent;
        console.log(`  Progress: ${percent}% (${current}/${total} sessions, ${messageCount.toLocaleString()} messages)...`);
      }
    }
  };

  try {
    const result = await indexer.reindexAll({ onProgress: renderProgress });
    if (isTty) process.stdout.write('\n');
    if (result.errors > 0) {
      const files = result.fileErrors.map(({ filePath, message }) => `  ${filePath}: ${message}`).join('\n');
      throw new Error(`Reindex failed; previous index retained. Fix ${result.errors} file(s) and retry:\n${files}`);
    }
    const duration = ((Date.now() - start) / 1000).toFixed(2);
    console.log(pc.green(
      `✓ Re-indexed ${result.indexedCount.toLocaleString()} sessions (${result.messageCount.toLocaleString()} messages) in ${duration}s`
    ));
  } finally {
    db.close();
  }
}

export function handleStats(): void {
  const db = new VaultDB();
  const stats = db.getStats();

  console.log(pc.bold(pc.cyan('🛡️  Agent Vault Statistics:')));
  console.log(`  ${pc.bold('Total Sessions:')} ${stats.totalSessions}`);
  console.log(`  ${pc.bold('Total Messages:')} ${stats.totalMessages}`);
  console.log(`  ${pc.bold('Sessions by Agent:')}`);
  for (const [agent, count] of Object.entries(stats.agents)) {
    console.log(`    - ${agent}: ${count}`);
  }
  if (Object.keys(stats.machines).length > 0) {
    console.log(`  ${pc.bold('Sessions by Machine:')}`);
    for (const [m, count] of Object.entries(stats.machines)) {
      console.log(`    - ${m}: ${count}`);
    }
  }

  db.close();
}

export async function handlePush(): Promise<void> {
  // First sync local agent conversations
  await handleSync({});

  console.log(pc.cyan('🚀 Committing and pushing to Git remote repository...'));
  const { getMachineInfo } = await import('../core/machine.js');
  const machine = getMachineInfo();
  const dateStr = new Date().toISOString().slice(0, 10);

  const vaultRoot = getVaultRoot();
  try {
    pushVaultData(vaultRoot, `sync(vault): ${machine.name} (${machine.id}) conversations at ${dateStr}`);
    console.log(pc.green('✓ Successfully pushed conversations to remote repository!'));
  } catch (err: any) {
    console.error(pc.red(`Push failed: ${err.message}`));
    process.exit(1);
  }
}

export async function handlePull(): Promise<void> {
  console.log(pc.cyan('📥 Pulling updates from Git remote repository...'));
  const vaultRoot = getVaultRoot();
  try {
    execSync('git pull', { cwd: vaultRoot, stdio: 'inherit' });
    await handleReindex();
    console.log(pc.green('✓ Pull and re-index completed successfully!'));
  } catch (err: any) {
    console.error(pc.red(`Pull failed: ${err.message}`));
    process.exit(1);
  }
}

export async function handleArchive(options: {
  before?: string;
  agent?: AgentType;
  session?: string;
  dryRun?: boolean;
}): Promise<void> {
  const db = new VaultDB();
  const { LifecycleManager } = await import('../core/lifecycle.js');
  const mgr = new LifecycleManager(db);

  const prefix = options.dryRun ? pc.yellow('[DRY RUN] ') : '';
  console.log(pc.cyan(`${prefix}📦 Archiving conversation sessions...`));

  try {
    const res = await mgr.archive({
      before: options.before,
      agent: options.agent,
      sessionId: options.session,
      dryRun: options.dryRun,
    });

    if (res.archivedSessions === 0) {
      console.log(pc.yellow('No matching sessions found to archive.'));
      return;
    }

    const verb = options.dryRun ? 'Would archive' : 'Archived';
    console.log(
      pc.green(
        `✓ ${verb} ${pc.bold(res.archivedSessions.toLocaleString())} sessions (${res.archivedMessages.toLocaleString()} messages) to data/archive/`
      )
    );

    if (res.sessions.length > 0) {
      console.log(pc.dim('\nArchived sessions:'));
      for (const s of res.sessions.slice(0, 10)) {
        console.log(
          `  • [${pc.cyan(s.agent)}] ${pc.bold(s.id)} - ${s.title.slice(0, 50)} ${pc.dim(`(${s.updatedAt.slice(0, 10)})`)}`
        );
      }
      if (res.sessions.length > 10) {
        console.log(pc.dim(`    ... and ${res.sessions.length - 10} more`));
      }
    }

    if (!options.dryRun) {
      console.log(pc.dim('\nTip: Use `agent-vault unarchive <session-id>` to restore any archived session.'));
    }
  } catch (err: any) {
    console.error(pc.red(`Archive failed: ${err.message}`));
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

export async function handleUnarchive(sessionId: string): Promise<void> {
  const db = new VaultDB();
  const { LifecycleManager } = await import('../core/lifecycle.js');
  const mgr = new LifecycleManager(db);

  try {
    const res = await mgr.unarchive(sessionId);
    console.log(pc.green(`✓ Successfully unarchived session ${pc.bold(res.sessionId)}!`));
    console.log(`  • Title: ${res.title}`);
    console.log(`  • Agent: ${res.agent}`);
    console.log(`  • Restored to: ${pc.dim(res.filePath)}`);
    console.log(`  • Re-indexed into local vault.db`);
  } catch (err: any) {
    console.error(pc.red(`Unarchive failed: ${err.message}`));
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

export async function handlePrune(options: {
  olderThan?: string;
  maxToolChars?: string;
  agent?: AgentType;
  session?: string;
  dryRun?: boolean;
}): Promise<void> {
  const db = new VaultDB();
  const { LifecycleManager } = await import('../core/lifecycle.js');
  const mgr = new LifecycleManager(db);

  const prefix = options.dryRun ? pc.yellow('[DRY RUN] ') : '';
  const maxChars = options.maxToolChars ? parseInt(options.maxToolChars, 10) : 1500;
  console.log(pc.cyan(`${prefix}✂️  Pruning oversized tool outputs from sessions (cutoff: ${options.olderThan || '30d'})...`));

  try {
    const res = await mgr.prune({
      olderThan: options.olderThan,
      maxToolChars: maxChars,
      agent: options.agent,
      sessionId: options.session,
      dryRun: options.dryRun,
    });

    if (res.prunedSessions === 0) {
      console.log(pc.yellow('Everything is already lean! No oversized tool outputs found to prune.'));
      return;
    }

    const savedMb = (res.bytesSaved / (1024 * 1024)).toFixed(2);
    const savedKb = (res.bytesSaved / 1024).toFixed(1);
    const sizeStr = res.bytesSaved > 1024 * 1024 ? `${savedMb} MB` : `${savedKb} KB`;

    const verb = options.dryRun ? 'Would prune' : 'Pruned';
    console.log(
      pc.green(
        `✓ ${verb} ${pc.bold(res.prunedSessions.toLocaleString())} sessions (${res.prunedMessages.toLocaleString()} messages trimmed), saving ${pc.bold(pc.yellow(sizeStr))}!`
      )
    );
  } catch (err: any) {
    console.error(pc.red(`Prune failed: ${err.message}`));
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

export async function handleVacuum(): Promise<void> {
  const db = new VaultDB();
  const { LifecycleManager } = await import('../core/lifecycle.js');
  const mgr = new LifecycleManager(db);

  console.log(pc.cyan('🧹 Vacuuming SQLite database and defragmenting FTS5 index...'));
  try {
    const res = mgr.vacuum();
    const beforeMb = (res.beforeBytes / (1024 * 1024)).toFixed(2);
    const afterMb = (res.afterBytes / (1024 * 1024)).toFixed(2);
    const reclaimedMb = (res.bytesReclaimed / (1024 * 1024)).toFixed(2);

    console.log(
      pc.green(
        `✓ Database vacuum complete!\n  • Before: ${beforeMb} MB\n  • After:  ${afterMb} MB\n  • Reclaimed: ${pc.bold(pc.yellow(`${reclaimedMb} MB`))}`
      )
    );
  } catch (err: any) {
    console.error(pc.red(`Vacuum failed: ${err.message}`));
  } finally {
    db.close();
  }
}
