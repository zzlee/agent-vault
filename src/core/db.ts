import Database, { type Database as DatabaseType, type Statement } from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import type {
  NormalizedSession,
  SearchResult,
  PagedSearchResult,
  SessionSummary,
  SessionIdCandidate,
  WorkspaceSummary,
} from './types.js';
import { getDbPath } from './paths.js';

export class VaultDB {
  private db: DatabaseType;
  private readonly dbPath: string;
  private upsertSessionStmt?: Statement;
  private insertSessionStmt?: Statement;
  private deleteMessagesStmt?: Statement;
  private deleteFtsStmt?: Statement;
  private insertMsgStmt?: Statement;
  private insertFtsStmt?: Statement;

  constructor(dbPath?: string, options?: { readonly?: boolean }) {
    const finalPath = dbPath || getDbPath();
    this.dbPath = finalPath;
    const readonly = options?.readonly ?? false;
    if (!readonly) {
      fs.mkdirSync(path.dirname(finalPath), { recursive: true });
    }

    this.db = new Database(finalPath, { timeout: 10000, readonly });
    this.db.pragma('busy_timeout = 10000');
    if (!readonly) {
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
      this.db.pragma('foreign_keys = ON');
    } else {
      this.db.pragma('query_only = ON');
    }
    this.db.pragma('temp_store = MEMORY');
    this.db.pragma('cache_size = -64000');
    this.db.pragma('mmap_size = 268435456');
    if (!readonly) {
      this.initSchema();
    }
  }

  private initSchema(): void {
    // In-place schema migration for older databases
    const tableExists = this.db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='sessions'`).get();
    if (tableExists) {
      const cols = this.db.prepare(`PRAGMA table_info(sessions)`).all() as Array<{ name: string }>;
      if (!cols.some((c) => c.name === 'machine_id')) {
        this.db.exec(`ALTER TABLE sessions ADD COLUMN machine_id TEXT NOT NULL DEFAULT '';`);
      }
      if (!cols.some((c) => c.name === 'machine_name')) {
        this.db.exec(`ALTER TABLE sessions ADD COLUMN machine_name TEXT NOT NULL DEFAULT '';`);
      }
    }

    // Check if search_fts has the old shadow content table search_fts_content
    const hasShadowContent = this.db.prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='search_fts_content'`
    ).get();

    if (hasShadowContent) {
      // Migrate from internal-content FTS5 to external-content view table, saving ~600MB
      this.db.exec(`
        DROP TABLE IF EXISTS search_fts;
        DROP VIEW IF EXISTS message_view;
        CREATE VIEW message_view AS
        SELECT m.rowid AS rowid, s.title AS title, s.workspace AS workspace, m.content AS content
        FROM messages m
        JOIN sessions s ON s.id = m.session_id;

        CREATE VIRTUAL TABLE search_fts USING fts5(
          title,
          workspace,
          content,
          content='message_view',
          content_rowid='rowid',
          tokenize='unicode61'
        );

        INSERT INTO search_fts(rowid, title, workspace, content)
        SELECT rowid, title, workspace, content FROM message_view;

        VACUUM;
      `);
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        agent TEXT NOT NULL,
        machine_id TEXT NOT NULL,
        machine_name TEXT NOT NULL,
        hostname TEXT NOT NULL,
        platform TEXT NOT NULL,
        native_id TEXT NOT NULL,
        title TEXT NOT NULL,
        workspace TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        message_count INTEGER NOT NULL DEFAULT 0,
        file_path TEXT
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        timestamp TEXT,
        step_index INTEGER,
        has_tool_calls INTEGER DEFAULT 0,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_agent ON sessions(agent);
      CREATE INDEX IF NOT EXISTS idx_sessions_machine_id ON sessions(machine_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_machine_name ON sessions(machine_name);
      CREATE INDEX IF NOT EXISTS idx_sessions_updated_at ON sessions(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sessions_workspace ON sessions(workspace);
      CREATE INDEX IF NOT EXISTS idx_messages_session_id ON messages(session_id);
      CREATE INDEX IF NOT EXISTS idx_messages_session_order ON messages(session_id, step_index, timestamp);
      CREATE INDEX IF NOT EXISTS idx_messages_role ON messages(role);

      CREATE VIEW IF NOT EXISTS message_view AS
      SELECT m.rowid AS rowid, s.title AS title, s.workspace AS workspace, m.content AS content
      FROM messages m
      JOIN sessions s ON s.id = m.session_id;

      CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
        title,
        workspace,
        content,
        content='message_view',
        content_rowid='rowid',
        tokenize = 'unicode61'
      );
    `);
  }

  private ensurePreparedStatements(): void {
    if (this.upsertSessionStmt) return;

    this.upsertSessionStmt = this.db.prepare(`
      INSERT INTO sessions (
        id, agent, machine_id, machine_name, hostname, platform, native_id, title, workspace,
        created_at, updated_at, message_count, file_path
      ) VALUES (
        @id, @agent, @machine_id, @machine_name, @hostname, @platform, @native_id, @title, @workspace,
        @created_at, @updated_at, @message_count, @file_path
      )
      ON CONFLICT(id) DO UPDATE SET
        machine_id = excluded.machine_id,
        machine_name = excluded.machine_name,
        title = excluded.title,
        workspace = excluded.workspace,
        updated_at = excluded.updated_at,
        message_count = excluded.message_count,
        file_path = excluded.file_path
    `);

    this.insertSessionStmt = this.db.prepare(`
      INSERT INTO sessions (
        id, agent, machine_id, machine_name, hostname, platform, native_id, title, workspace,
        created_at, updated_at, message_count, file_path
      ) VALUES (
        @id, @agent, @machine_id, @machine_name, @hostname, @platform, @native_id, @title, @workspace,
        @created_at, @updated_at, @message_count, @file_path
      )
    `);

    this.deleteFtsStmt = this.db.prepare(`
      INSERT INTO search_fts(search_fts, rowid, title, workspace, content)
      SELECT 'delete', m.rowid, s.title, s.workspace, m.content
      FROM messages m
      JOIN sessions s ON s.id = m.session_id
      WHERE s.id = ?
    `);

    this.deleteMessagesStmt = this.db.prepare(`DELETE FROM messages WHERE session_id = ?`);

    this.insertMsgStmt = this.db.prepare(`
      INSERT INTO messages (id, session_id, role, content, timestamp, step_index, has_tool_calls)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    this.insertFtsStmt = this.db.prepare(`
      INSERT INTO search_fts (rowid, title, workspace, content)
      VALUES (?, ?, ?, ?)
    `);
  }

  public clearAll(): void {
    this.db.exec(`
      DELETE FROM messages;
      DELETE FROM sessions;
      INSERT INTO search_fts(search_fts) VALUES('delete-all');
    `);
  }

  /** Keep existing readers on the previous index until every replacement row is ready. */
  public rebuildIndex(populate: () => void): void {
    this.db.transaction(() => {
      this.clearAll();
      populate();
    }).immediate();
  }

  private doInsertSessionContent(session: NormalizedSession, filePath?: string, isFresh: boolean = false): void {
    this.ensurePreparedStatements();

    const sessionParams = {
      id: session.id,
      agent: session.agent,
      machine_id: session.machine?.id || session.machine?.hostname || 'unknown',
      machine_name: session.machine?.name || session.machine?.hostname || 'unknown',
      hostname: session.machine?.hostname || 'unknown',
      platform: session.machine?.platform || '',
      native_id: session.session.native_id,
      title: session.session.title || '(untitled)',
      workspace: session.session.workspace || '',
      created_at: session.session.created_at,
      updated_at: session.session.updated_at,
      message_count: session.messages.length,
      file_path: filePath || '',
    };

    if (isFresh) {
      this.insertSessionStmt!.run(sessionParams);
    } else {
      this.upsertSessionStmt!.run(sessionParams);
      this.deleteFtsStmt!.run(session.id);
      this.deleteMessagesStmt!.run(session.id);
    }

    const seenMsgIds = new Set<string>();

    for (const msg of session.messages) {
      let msgId = msg.id;
      let globalMsgId = `${session.id}:${msgId}`;
      let suffix = 1;
      while (seenMsgIds.has(globalMsgId)) {
        msgId = `${msg.id}_${suffix++}`;
        globalMsgId = `${session.id}:${msgId}`;
      }
      seenMsgIds.add(globalMsgId);

      let role = msg.role;
      let content = msg.content;
      // Backward compatibility for existing data where reasoning was saved with [Reasoning] prefix under assistant
      if (role === 'assistant' && (content.startsWith('[Reasoning]\n') || content.startsWith('[Reasoning]\r\n'))) {
        role = 'thinking';
        content = content.replace(/^\[Reasoning\]\r?\n/, '').trim();
      }

      const info = this.insertMsgStmt!.run(
        globalMsgId,
        session.id,
        role,
        content,
        msg.timestamp || null,
        msg.step_index ?? null,
        msg.has_tool_calls ? 1 : 0
      );

      if (content && content.trim()) {
        this.insertFtsStmt!.run(
          info.lastInsertRowid,
          session.session.title || '',
          session.session.workspace || '',
          content
        );
      }
    }
  }

  public upsertSession(session: NormalizedSession, filePath?: string): void {
    if (this.db.inTransaction) {
      this.doInsertSessionContent(session, filePath, false);
    } else {
      this.db.transaction(() => {
        this.doInsertSessionContent(session, filePath, false);
      })();
    }
  }

  public deleteSession(id: string): void {
    this.ensurePreparedStatements();
    const runDelete = () => {
      this.deleteFtsStmt!.run(id);
      this.deleteMessagesStmt!.run(id);
      this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    };

    if (this.db.inTransaction) {
      runDelete();
    } else {
      this.db.transaction(runDelete)();
    }
  }

  public vacuum(): void {
    this.db.exec('VACUUM;');
  }

  public insertSessionsBatch(items: Array<{ session: NormalizedSession; filePath?: string }>, isFresh: boolean = true): void {
    const tx = this.db.transaction(() => {
      for (const item of items) {
        try {
          this.doInsertSessionContent(item.session, item.filePath, isFresh);
        } catch (cause) {
          throw new Error(`Failed to index ${item.filePath ?? item.session.id}: ${cause instanceof Error ? cause.message : cause}`, { cause });
        }
      }
    });
    tx();
  }

  public search(
    query: string,
    options: {
      agent?: string;
      machine?: string;
      workspace?: string;
      role?: string;
      limit?: number;
      since?: string;
      until?: string;
      highlight?: { open: string; close: string };
    } = {}
  ): SearchResult[] {
    const limit = options.limit || 20;

    // Clean up query for FTS5 (avoid syntax break on special characters)
    const sanitizedQuery = query
      .replace(/['"*]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((term) => `"${term}"`)
      .join(' ');

    if (!sanitizedQuery) return [];

    const openTag = options.highlight?.open ?? '\x1b[33m\x1b[1m';
    const closeTag = options.highlight?.close ?? '\x1b[0m';

    // One row per conversation. NOTE: FTS5 snippet()/rank() cannot be used
    // inside a GROUP BY subquery ("unable to use function snippet in the
    // requested context"), so this runs in two steps:
    //   1. grouped session ids + matchCount ordered by best rank;
    //   2. best-match snippet per session (N small queries, N <= limit).
    let filterSql = '';
    const filterParams: unknown[] = [];

    if (options.agent) {
      filterSql += ` AND s.agent = ?`;
      filterParams.push(options.agent);
    }
    if (options.machine) {
      filterSql += ` AND (s.machine_id LIKE ? OR s.machine_name LIKE ?)`;
      filterParams.push(`%${options.machine}%`, `%${options.machine}%`);
    }
    if (options.workspace) {
      filterSql += ` AND s.workspace LIKE ?`;
      filterParams.push(`%${options.workspace}%`);
    }
    let roleFilter = '';
    const roleParams: unknown[] = [];
    if (options.role) {
      if (options.role.toLowerCase() === 'thinking') {
        roleFilter = ` AND (LOWER(m.role) = 'thinking' OR m.content LIKE '[Reasoning]%')`;
      } else {
        roleFilter = ` AND LOWER(m.role) = ?`;
        roleParams.push(options.role.toLowerCase());
      }
    }
    if (options.since) {
      filterSql += ` AND s.updated_at >= ?`;
      filterParams.push(options.since);
    }
    if (options.until) {
      filterSql += ` AND s.updated_at <= ?`;
      filterParams.push(options.until);
    }

    const groupSql = `
      SELECT
        s.id AS sessionId,
        s.agent,
        s.machine_id AS machineId,
        s.machine_name AS machineName,
        s.title,
        s.workspace,
        s.updated_at AS updatedAt,
        COUNT(*) AS matchCount,
        min(rank) AS bestRank
      FROM search_fts
      JOIN messages m ON m.rowid = search_fts.rowid
      JOIN sessions s ON s.id = m.session_id
      WHERE search_fts MATCH ? ${filterSql}${roleFilter}
      GROUP BY s.id
      ORDER BY bestRank
      LIMIT ?
    `;

    const groups = this.db.prepare(groupSql).all(
      sanitizedQuery,
      ...filterParams,
      ...roleParams,
      limit
    ) as Array<{
      sessionId: string;
      agent: SearchResult['agent'];
      machineId: string;
      machineName: string;
      title: string;
      workspace?: string;
      updatedAt: string;
      matchCount: number;
    }>;

    const bestStmt = this.db.prepare(`
      SELECT
        m.role,
        snippet(search_fts, -1, ?, ?, '...', 25) AS snippet
      FROM search_fts
      JOIN messages m ON m.rowid = search_fts.rowid
      WHERE search_fts MATCH ? AND m.session_id = ?${roleFilter}
      ORDER BY rank
      LIMIT 1
    `);

    return groups.map((g) => {
      const best = bestStmt.get(openTag, closeTag, sanitizedQuery, g.sessionId, ...roleParams) as {
        role: SearchResult['role'];
        snippet: string;
      };
      return {
        sessionId: g.sessionId,
        agent: g.agent,
        machineId: g.machineId,
        machineName: g.machineName,
        title: g.title,
        workspace: g.workspace,
        role: best.role,
        snippet: best.snippet,
        updatedAt: g.updatedAt,
        matchCount: g.matchCount,
      };
    });
  }

  public searchPaged(
    query: string,
    options: {
      agent?: string;
      machine?: string;
      workspace?: string;
      role?: string;
      page?: number;
      limit?: number;
      since?: string;
      until?: string;
      highlight?: { open: string; close: string };
    } = {}
  ): PagedSearchResult {
    const page = Math.max(1, options.page || 1);
    const limit = Math.max(1, Math.min(100, options.limit || 20));
    const offset = (page - 1) * limit;

    const sanitizedQuery = query
      .replace(/['"*]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((term) => `"${term}"`)
      .join(' ');

    if (!sanitizedQuery) {
      return {
        results: [],
        total: 0,
        page,
        pageSize: limit,
        totalPages: 0,
      };
    }

    const openTag = options.highlight?.open ?? '<mark>';
    const closeTag = options.highlight?.close ?? '</mark>';

    let filterSql = '';
    const filterParams: unknown[] = [];

    if (options.agent) {
      filterSql += ` AND s.agent = ?`;
      filterParams.push(options.agent);
    }
    if (options.machine) {
      filterSql += ` AND (s.machine_id LIKE ? OR s.machine_name LIKE ?)`;
      filterParams.push(`%${options.machine}%`, `%${options.machine}%`);
    }
    if (options.workspace) {
      filterSql += ` AND s.workspace LIKE ?`;
      filterParams.push(`%${options.workspace}%`);
    }
    if (options.role) {
      if (options.role.toLowerCase() === 'thinking') {
        filterSql += ` AND (LOWER(m.role) = 'thinking' OR m.content LIKE '[Reasoning]%')`;
      } else {
        filterSql += ` AND LOWER(m.role) = ?`;
        filterParams.push(options.role.toLowerCase());
      }
    }
    if (options.since) {
      filterSql += ` AND s.updated_at >= ?`;
      filterParams.push(options.since);
    }
    if (options.until) {
      filterSql += ` AND s.updated_at <= ?`;
      filterParams.push(options.until);
    }

    const countSql = `
      SELECT COUNT(DISTINCT s.id) AS total
      FROM search_fts
      JOIN messages m ON m.rowid = search_fts.rowid
      JOIN sessions s ON s.id = m.session_id
      WHERE search_fts MATCH ? ${filterSql}
    `;
    const countRow = this.db.prepare(countSql).get(sanitizedQuery, ...filterParams) as { total: number };
    const total = countRow ? countRow.total : 0;
    const totalPages = Math.ceil(total / limit);

    if (total === 0 || offset >= total) {
      return {
        results: [],
        total,
        page,
        pageSize: limit,
        totalPages,
      };
    }

    const querySql = `
      SELECT
        s.id AS sessionId,
        s.agent,
        s.machine_id AS machineId,
        s.machine_name AS machineName,
        s.title,
        s.workspace,
        s.updated_at AS updatedAt,
        COUNT(*) AS matchCount,
        min(rank) AS bestRank
      FROM search_fts
      JOIN messages m ON m.rowid = search_fts.rowid
      JOIN sessions s ON s.id = m.session_id
      WHERE search_fts MATCH ? ${filterSql}
      GROUP BY s.id
      ORDER BY bestRank
      LIMIT ? OFFSET ?
    `;

    const groups = this.db.prepare(querySql).all(
      sanitizedQuery,
      ...filterParams,
      limit,
      offset
    ) as Array<{
      sessionId: string;
      agent: SearchResult['agent'];
      machineId: string;
      machineName: string;
      title: string;
      workspace?: string;
      updatedAt: string;
      matchCount: number;
    }>;

    // Role filter is message-level: restrict the best-snippet lookup to it.
    let bestRoleFilter = '';
    const bestRoleParams: unknown[] = [];
    if (options.role) {
      if (options.role.toLowerCase() === 'thinking') {
        bestRoleFilter = ` AND (LOWER(m.role) = 'thinking' OR m.content LIKE '[Reasoning]%')`;
      } else {
        bestRoleFilter = ` AND LOWER(m.role) = ?`;
        bestRoleParams.push(options.role.toLowerCase());
      }
    }

    const bestStmt = this.db.prepare(`
      SELECT
        m.role,
        snippet(search_fts, -1, ?, ?, '...', 25) AS snippet
      FROM search_fts
      JOIN messages m ON m.rowid = search_fts.rowid
      WHERE search_fts MATCH ? AND m.session_id = ?${bestRoleFilter}
      ORDER BY rank
      LIMIT 1
    `);

    const results = groups.map((g) => {
      const best = bestStmt.get(openTag, closeTag, sanitizedQuery, g.sessionId, ...bestRoleParams) as {
        role: SearchResult['role'];
        snippet: string;
      };
      return {
        sessionId: g.sessionId,
        agent: g.agent,
        machineId: g.machineId,
        machineName: g.machineName,
        title: g.title,
        workspace: g.workspace,
        role: best.role,
        snippet: best.snippet,
        updatedAt: g.updatedAt,
        matchCount: g.matchCount,
      };
    });

    return {
      results,
      total,
      page,
      pageSize: limit,
      totalPages,
    };
  }

  public listMachines(): Array<{ machineId: string; machineName: string; count: number }> {
    return this.db.prepare(`
      SELECT machine_id AS machineId, machine_name AS machineName, COUNT(*) AS count
      FROM sessions
      GROUP BY machine_id, machine_name
      ORDER BY count DESC
    `).all() as Array<{ machineId: string; machineName: string; count: number }>;
  }

  public listAgents(): Array<{ agent: string; count: number }> {
    return this.db.prepare(`
      SELECT agent, COUNT(*) AS count
      FROM sessions
      GROUP BY agent
      ORDER BY count DESC
    `).all() as Array<{ agent: string; count: number }>;
  }

  public listWorkspaces(options: { limit?: number; search?: string } = {}): WorkspaceSummary[] {
    const limit = options.limit || 50;
    let sql = `
      SELECT 
        workspace,
        COUNT(*) as sessionCount,
        MAX(updated_at) as lastUpdatedAt,
        GROUP_CONCAT(DISTINCT agent) as agents
      FROM sessions
      WHERE workspace IS NOT NULL AND TRIM(workspace) != ''
    `;
    const params: unknown[] = [];

    if (options.search) {
      sql += ` AND workspace LIKE ?`;
      params.push(`%${options.search}%`);
    }

    sql += ` GROUP BY workspace ORDER BY lastUpdatedAt DESC LIMIT ?`;
    params.push(limit);

    const rows = this.db.prepare(sql).all(...params) as Array<{
      workspace: string;
      sessionCount: number;
      lastUpdatedAt: string;
      agents: string;
    }>;

    return rows.map((r) => ({
      workspace: r.workspace,
      sessionCount: r.sessionCount,
      agents: (r.agents ? r.agents.split(',') : []) as any,
      lastUpdatedAt: r.lastUpdatedAt,
    }));
  }

  public listSessions(options: { agent?: string; machine?: string; workspace?: string; limit?: number } = {}): SessionSummary[] {
    const limit = options.limit || 25;
    let sql = `
      SELECT 
        id, agent, machine_id AS machineId, machine_name AS machineName, native_id AS nativeId, title, workspace,
        created_at AS createdAt, updated_at AS updatedAt, message_count AS messageCount
      FROM sessions
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (options.agent) {
      sql += ` AND agent = ?`;
      params.push(options.agent);
    }
    if (options.machine) {
      sql += ` AND (machine_id LIKE ? OR machine_name LIKE ?)`;
      params.push(`%${options.machine}%`, `%${options.machine}%`);
    }
    if (options.workspace) {
      sql += ` AND workspace LIKE ?`;
      params.push(`%${options.workspace}%`);
    }

    sql += ` ORDER BY updated_at DESC LIMIT ?`;
    params.push(limit);

    return this.db.prepare(sql).all(...params) as SessionSummary[];
  }

  public listSessionsPaged(
    options: {
      agent?: string;
      machine?: string;
      workspace?: string;
      search?: string;
      page?: number;
      limit?: number;
    } = {}
  ): { sessions: SessionSummary[]; total: number; page: number; pageSize: number; totalPages: number } {
    const page = Math.max(1, options.page || 1);
    const limit = Math.max(1, Math.min(100, options.limit || 25));
    const offset = (page - 1) * limit;

    let filterSql = '';
    const params: unknown[] = [];

    if (options.agent) {
      filterSql += ` AND agent = ?`;
      params.push(options.agent);
    }
    if (options.machine) {
      filterSql += ` AND (machine_id LIKE ? OR machine_name LIKE ?)`;
      params.push(`%${options.machine}%`, `%${options.machine}%`);
    }
    if (options.workspace) {
      filterSql += ` AND workspace LIKE ?`;
      params.push(`%${options.workspace}%`);
    }
    if (options.search) {
      filterSql += ` AND (title LIKE ? OR workspace LIKE ?)`;
      params.push(`%${options.search}%`, `%${options.search}%`);
    }

    const countRow = this.db.prepare(`SELECT COUNT(*) AS total FROM sessions WHERE 1=1 ${filterSql}`).get(...params) as { total: number };
    const total = countRow ? countRow.total : 0;
    const totalPages = Math.ceil(total / limit);

    if (total === 0 || offset >= total) {
      return { sessions: [], total, page, pageSize: limit, totalPages };
    }

    const sql = `
      SELECT 
        id, agent, machine_id AS machineId, machine_name AS machineName, native_id AS nativeId, title, workspace,
        created_at AS createdAt, updated_at AS updatedAt, message_count AS messageCount
      FROM sessions
      WHERE 1=1 ${filterSql}
      ORDER BY updated_at DESC
      LIMIT ? OFFSET ?
    `;

    const sessions = this.db.prepare(sql).all(...params, limit, offset) as SessionSummary[];
    return { sessions, total, page, pageSize: limit, totalPages };
  }

  public getSessionMeta(id: string): { id: string; updatedAt: string; messageCount: number } | null {
    const row = this.db.prepare(`
      SELECT id, updated_at AS updatedAt, message_count AS messageCount
      FROM sessions
      WHERE id = ?
    `).get(id) as { id: string; updatedAt: string; messageCount: number } | undefined;
    return row || null;
  }

  public getSessionMetaMap(agent?: string): Map<string, { id: string; updatedAt: string; messageCount: number }> {
    let sql = `SELECT id, updated_at AS updatedAt, message_count AS messageCount FROM sessions`;
    const params: unknown[] = [];
    if (agent) {
      sql += ` WHERE agent = ?`;
      params.push(agent);
    }
    const rows = this.db.prepare(sql).all(...params) as Array<{ id: string; updatedAt: string; messageCount: number }>;
    const map = new Map<string, { id: string; updatedAt: string; messageCount: number }>();
    for (const r of rows) {
      map.set(r.id, r);
    }
    return map;
  }

  public getSession(
    id: string,
    options: { role?: string; noTools?: boolean; window?: { offset: number; limit: number; preview?: boolean } } = {}
  ): { session: SessionSummary; messages: any[] } | null {
    const selectSessionSql = `
      SELECT 
        id, agent, machine_id AS machineId, machine_name AS machineName, native_id AS nativeId, title, workspace,
        created_at AS createdAt, updated_at AS updatedAt, message_count AS messageCount, file_path AS filePath
      FROM sessions
      WHERE id = ?
    `;

    let session = this.db.prepare(selectSessionSql).get(id) as SessionSummary | undefined;

    // Fall back to a partial/native ID lookup, but only when it is unambiguous.
    if (!session) {
      const { matches } = this.resolveSessionId(id);
      if (matches.length === 1) {
        session = this.db.prepare(selectSessionSql).get(matches[0].id) as SessionSummary | undefined;
      }
    }

    if (!session) return null;

    let filter = `session_id = ?`;
    const msgParams: unknown[] = [session.id];

    if (options.role) {
      if (options.role.toLowerCase() === 'thinking') {
        filter += ` AND (LOWER(role) = 'thinking' OR content LIKE '[Reasoning]%')`;
      } else {
        filter += ` AND LOWER(role) = ?`;
        msgParams.push(options.role.toLowerCase());
      }
    }
    if (options.noTools) {
      filter += ` AND LOWER(role) != 'tool'`;
      if (options.window) filter += ` AND substr(content, 1, 11) != '[Tool Call:'`;
    }

    const order = ` ORDER BY step_index, timestamp, rowid`;
    if (options.window) {
      filter = `rowid IN (SELECT rowid FROM messages WHERE ${filter}${order} LIMIT ? OFFSET ?)`;
      msgParams.push(options.window.limit, options.window.offset);
    }
    const body = options.window?.preview
      ? `substr(content, 1, 4096) AS content, length(substr(content, 4097, 1)) > 0 AS truncated`
      : `content`;
    const msgSql = `SELECT id, role, ${body}, timestamp, step_index AS stepIndex, has_tool_calls AS hasToolCalls
      FROM messages WHERE ${filter} ${order}`;
    const messages = this.db.prepare(msgSql).all(...msgParams);

    return { session, messages };
  }

  public getMessageBody(sessionId: string, messageId: string): { content: string } | undefined {
    return this.db.prepare('SELECT content FROM messages WHERE session_id = ? AND id = ?')
      .get(sessionId, messageId) as { content: string } | undefined;
  }

  /**
   * Resolve a full session ID from an exact or partial identifier.
   *
   * Exact IDs take precedence. Otherwise the identifier is matched as a
   * case-sensitive substring against both the vault session ID and the
   * agent-native session ID, newest sessions first. Returns `exact: true`
   * when the identifier matched a session verbatim.
   */
  public resolveSessionId(partialId: string): { exact: boolean; matches: SessionIdCandidate[] } {
    const needle = partialId.trim();
    if (!needle) return { exact: false, matches: [] };

    const selectSql = `
      SELECT
        id, agent, machine_id AS machineId, machine_name AS machineName,
        native_id AS nativeId, title, workspace, updated_at AS updatedAt
      FROM sessions
      WHERE `;

    const exact = this.db.prepare(`${selectSql}id = ?`).get(needle) as SessionIdCandidate | undefined;
    if (exact) return { exact: true, matches: [exact] };

    // Escape LIKE wildcards so user input is treated literally.
    const escaped = needle.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const matches = this.db.prepare(`
      ${selectSql}(id LIKE ? ESCAPE '\\' OR native_id LIKE ? ESCAPE '\\')
      ORDER BY updated_at DESC
      LIMIT 20
    `).all(`%${escaped}%`, `%${escaped}%`) as SessionIdCandidate[];

    return { exact: false, matches };
  }

  public getStats(): { totalSessions: number; totalMessages: number; agents: Record<string, number>; machines: Record<string, number> } {
    const countRow = this.db.prepare(`
      SELECT 
        (SELECT COUNT(*) FROM sessions) as totalSessions,
        (SELECT COUNT(*) FROM messages) as totalMessages
    `).get() as { totalSessions: number; totalMessages: number };

    const agentRows = this.db.prepare(`
      SELECT agent, COUNT(*) as count FROM sessions GROUP BY agent
    `).all() as Array<{ agent: string; count: number }>;

    const machineRows = this.db.prepare(`
      SELECT machine_name, COUNT(*) as count FROM sessions GROUP BY machine_name
    `).all() as Array<{ machine_name: string; count: number }>;

    const agents: Record<string, number> = {};
    for (const row of agentRows) {
      agents[row.agent] = row.count;
    }

    const machines: Record<string, number> = {};
    for (const row of machineRows) {
      machines[row.machine_name] = row.count;
    }

    return {
      totalSessions: countRow.totalSessions,
      totalMessages: countRow.totalMessages,
      agents,
      machines,
    };
  }

  public getPath(): string {
    return this.dbPath;
  }

  public close(): void {
    this.db.close();
  }
}

/**
 * Checks whether the local SQLite index exists, passes SQLite quick_check,
 * and contains the core schema tables/views without creating or mutating the file.
 */
export function isVaultDbHealthy(dbPath: string = getDbPath()): boolean {
  if (!fs.existsSync(dbPath)) {
    return false;
  }
  let db: DatabaseType | undefined;
  try {
    const stat = fs.statSync(dbPath);
    if (!stat.isFile() || stat.size === 0) {
      return false;
    }
    db = new Database(dbPath, { readonly: true, fileMustExist: true, timeout: 10000 });
    db.pragma('busy_timeout = 10000');
    db.pragma('query_only = ON');

    const quickCheck = db.pragma('quick_check', { simple: true });
    if (quickCheck !== 'ok') {
      return false;
    }

    db.prepare('SELECT 1 FROM sessions LIMIT 1').get();
    db.prepare('SELECT 1 FROM messages LIMIT 1').get();
    db.prepare('SELECT 1 FROM search_fts LIMIT 1').get();
    return true;
  } catch {
    return false;
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close errors on a corrupted database handle.
    }
  }
}
