import fs from 'node:fs';
import path from 'node:path';
import type { VaultDB } from './db.js';

/** Without a database this only inspects files. With one, remove byte-identical active copies. */
export function inspectArchiveConflicts(activeDir: string, archiveDir: string, applyTo?: VaultDB) {
  const result: Array<{ id: string; identical: boolean }> = [];
  if (!fs.existsSync(archiveDir)) return result;
  for (const agent of fs.readdirSync(archiveDir, { withFileTypes: true })) {
    if (!agent.isDirectory()) continue;
    const directory = path.join(archiveDir, agent.name);
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const active = path.join(activeDir, agent.name, entry.name);
      const archived = path.join(directory, entry.name);
      const stat = fs.lstatSync(active, { throwIfNoEntry: false });
      if (!stat?.isFile()) continue;
      const id = path.basename(entry.name, '.json');
      const identical = stat.size === fs.statSync(archived).size &&
        fs.readFileSync(active).equals(fs.readFileSync(archived));
      if (identical && applyTo) {
        fs.unlinkSync(active);
        try {
          applyTo.deleteSession(id);
        } catch (cause) {
          throw new Error(`Archive retained for ${id}, but index update failed. Run agent-vault reindex.`, { cause });
        }
      }
      result.push({ id, identical });
    }
  }
  return result;
}
