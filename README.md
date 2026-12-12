# agent-vault 🛡️

> Unified conversation history aggregator, search engine, and cross-machine vault for AI coding agents (`pi`, `opencode`, `agy`, `freebuff`, `hermes`, and `codex`).

`agent-vault` solves the fragmentation of AI coding conversations. When you work across multiple machines (desktop, laptop, servers) and multiple AI agents, your decision logs, troubleshooting steps, and context are scattered across various formats and directories. `agent-vault` continuously ingests, sanitizes, normalizes, indexes, and synchronizes all sessions into a Git-backed, collision-free vault with instant full-text search and a built-in MCP server.

---

## 🌟 Key Features

- 🤖 **6 Supported AI Agents**: Native zero-config adapters for `pi`, `opencode`, `agy` (Antigravity), `freebuff` (Codebuff AI / Manicode), `hermes` (Nous Research), and `codex` (OpenAI Codex CLI).
- 🌐 **Git-Native Multi-Machine Vault**: Collision-free machine naming ensures effortless cross-machine collaboration without Git merge conflicts.
- ⚡ **Local High-Performance FTS5 Engine**: Local SQLite with Full-Text Search enables sub-millisecond querying across tens of thousands of messages.
- 🔒 **Automated Secret Sanitization**: Redacts sensitive API keys (OpenAI, Anthropic, Google, AWS, GitHub) and Bearer tokens before writing to Git.
- 🔌 **Streamable HTTP MCP Server (SSE)**: Built-in Model Context Protocol server exposing 6 tools (`vault_search`, `vault_get_session`, `vault_list_workspaces`, `vault_list_sessions`, `vault_get_stats`, `vault_sync`) and the `recall_solution` prompt to any AI assistant.
- 📝 **Flexible Export**: View sessions in rich terminal color, export to clean GitHub Flavored Markdown, or dump raw JSON.

---

## 🤖 Supported Agents

| Agent | Default Storage Location | Format | Extraction Details |
| :--- | :--- | :--- | :--- |
| **pi coding agent** | `~/.pi/agent/sessions/--<workspace>--/*.jsonl` | JSON Lines (`v3`) | Streams lines using Node `readline`. Parses first `session` turn for metadata and subsequent `message` turns for user/assistant roles and tool calls. |
| **opencode** | `~/.local/share/opencode/opencode.db` | SQLite (Drizzle ORM) | Read-only connection. Uses v2 tables (`session_v2` + `session_message`) first, with legacy `session`/`message`/`part` tables as fallback. Combines message parts and associates directory workspaces. |
| **agy (Antigravity)** | `~/.gemini/antigravity-cli/` | SQLite + JSONL | Queries `conversation_summaries.db` for session index, then parses `brain/<id>/.system_generated/logs/transcript.jsonl` for turn-by-turn history. |
| **freebuff (Manicode)** | `~/.config/manicode/projects/<project>/chats/` | JSON | Reads `chat-messages.json` (user/assistant blocks & tool calls), `chat-meta.json` (title & counts), and `run-state.json` (workspace). |
| **hermes (Nous Research)** | `~/.hermes/state.db` | SQLite / JSONL | Reads `sessions` and `messages` tables via dynamic PRAGMA inspection; supports profile paths (`profiles/*/state.db`) and fallback JSONL transcripts. |
| **codex (OpenAI Codex)** | `~/.codex/sessions/` | JSON Lines + SQLite (`state_*.sqlite`) | Inspects `state_*.sqlite` threads metadata with fallback to `session_meta`. Parses clean user messages from `event_msg`, assistant responses, tool calls (`function_call`), tool outputs (`function_call_output`), and reasoning traces. |

### Environment Overrides

You can customize search locations or machine identities via environment variables:

| Variable | Description | Default |
| :--- | :--- | :--- |
| `AGENT_VAULT_MACHINE_NAME` | Custom human-readable alias for this machine | System hostname |
| `AGENT_VAULT_DIR` | Custom path to the vault data repository (highest priority: `AGENT_VAULT_DIR` > `cwd` vault > `~/.config/agent-vault/config.json` > package directory) | Auto-detected |
| `MANICODE_DIR` / `FREEBUFF_DIR` | Custom directory for Freebuff / Manicode data | `~/.config/manicode` |
| `HERMES_HOME` | Custom home directory for Nous Hermes Agent | `~/.hermes` |
| `CODEX_HOME` | Custom home directory for OpenAI Codex CLI | `~/.codex` |

### Installer Options (`install.sh`)

| Variable | Description | Default |
| :--- | :--- | :--- |
| `AGENT_VAULT_HOME` | Standalone installation root directory | `${XDG_DATA_HOME:-~/.local/share}/agent-vault` |
| `AGENT_VAULT_BIN_DIR` | Directory where the `agent-vault` wrapper binary is placed | `~/.local/bin` |
| `AGENT_VAULT_HOST` | Host bound by the registered `agent-vault.service` | `127.0.0.1` |
| `AGENT_VAULT_PORT` | Port bound by the registered `agent-vault.service` | `3000` |
| `AGENT_VAULT_NO_SERVICE` | Set to `1` to skip registering/starting the `systemd --user` service | `0` |
| `AGENT_VAULT_REF` | Git branch or tag ref to install | `main` |
| `AGENT_VAULT_VERSION` | Specific release tag (e.g. `v1.2.0` or `latest`) to install | _(unset)_ |

---

## 🚀 Quickstart

### 1. One-Line Install (Recommended)

Install `agent-vault` standalone into `~/.local/share/agent-vault/app`, link the CLI at `~/.local/bin/agent-vault`, and (on Linux with `systemd --user`) automatically register and start `agent-vault.service`:

```bash
curl -fsSL https://raw.githubusercontent.com/zzlee/agent-vault/main/install.sh | sh
```

To skip registering the background service:

```bash
AGENT_VAULT_NO_SERVICE=1 curl -fsSL https://raw.githubusercontent.com/zzlee/agent-vault/main/install.sh | sh
```

### 2. Initialize or Point to Your Data Repository

```bash
# Option A: Create a new standard data repository at ~/agent-vault-data and configure it
agent-vault init

# Option B: Point agent-vault to an existing data repository
agent-vault repo ~/path/to/agent-vault-data

# If the systemd service is running, restart it to pick up the new data repository
systemctl --user restart agent-vault
```

### 3. Alternative: Fresh Clone / Development Setup

If you are developing `agent-vault` locally:

```bash
git clone https://github.com/zzlee/agent-vault.git
cd agent-vault
./scripts/init.sh
```

`scripts/init.sh` installs dependencies, builds the TypeScript project into `dist/`, and links the `agent-vault` binary globally via `npm link`.

### 4. Verify Your Environment

Run `agent-vault doctor` to verify system health and detect installed agents:

```bash
agent-vault doctor
```

Output:
```text
🩺 Agent Vault System & Adapter Diagnostic

OS:         Linux 7.0.0-44-generic (x64)
Node:       v24.16.0
Machine ID: my-thinkpad-7ca7
Machine:    my-thinkpad (hostname: my-thinkpad)

1. Pi Coding Agent:
   ✓ Path found: /home/user/.pi/agent/sessions
   ✓ Format version detected: v3
   ✓ Found 158 session files across 27 workspaces.

2. OpenCode:
   ✓ Database found: /home/user/.local/share/opencode/opencode.db
   ✓ Schema: v2 format detected (session_v2 + session_message)
   ✓ Found 183 sessions / 8568 messages in database.

3. Agy (Antigravity CLI):
   ✓ Summaries DB found: /home/user/.gemini/antigravity-cli/conversation_summaries.db
   ✓ Found 50 conversation summaries.
   ✓ Brain directory with detailed transcripts present.

4. Freebuff (Codebuff AI / Manicode):
   ✓ Projects directory found: /home/user/.config/manicode/projects
   ✓ Format: JSON (chat-messages.json + chat-meta.json)
   ✓ Found 2 session(s) across 4 project(s).

5. Hermes Agent (Nous Research):
   ✓ Database found: /home/user/.hermes/state.db
   ✓ Found 296 sessions in state.db.

6. OpenAI Codex CLI:
   ✓ Sessions directory found: /home/user/.codex/sessions
   ✓ Format: JSON Lines rollout files (rollout-*.jsonl)
   ✓ Found 7 rollout session file(s).
   ✓ State database detected: state_5.sqlite

All active agents are compatible with current agent-vault adapters.
```

---

## 📖 CLI Usage Reference

### `agent-vault init [target-dir]`
Creates a standard `agent-vault-data` Git repository (default: `~/agent-vault-data`) with skeleton directories for all 6 agents, `.agentvault`, `.gitignore`, `package.json`, `README.md`, and `scripts/setup.sh`, persists the path in `~/.config/agent-vault/config.json`, and builds the local SQLite FTS5 index.

```bash
# Create an empty standard repository at ~/agent-vault-data
agent-vault init

# Create at a custom path and configure a Git remote
agent-vault init ~/my-vault-data --remote git@github.com:<user>/agent-vault-data.git

# Migrate existing sessions from the current active vault
agent-vault init --migrate

# Skip git init or initial reindex
agent-vault init --no-git --no-reindex
```

---

### `agent-vault repo [path]`
Displays or updates the global data repository path stored in `~/.config/agent-vault/config.json`.

```bash
# Show configured repo and effective vault root
agent-vault repo

# Point agent-vault to an existing data repository
agent-vault repo ~/agent-vault-data
```

---

### `agent-vault update`
Upgrades a standalone `install.sh` installation to the latest version (and updates/restarts `agent-vault.service` when `systemd --user` is available). If running from a local Git development checkout, it prints the equivalent `git pull && npm install && npm run build && npm link` command instead of overwriting the working tree.

```bash
# Upgrade to latest main
agent-vault update

# Install a specific release tag or branch/tag ref
agent-vault update --release v1.2.0
agent-vault update --ref main
```

---

### `agent-vault sync`
Extracts and normalizes local conversation histories from all available agents into `data/sessions/` and indexes them into SQLite FTS5.

```bash
# Sync all available agents on current machine
agent-vault sync

# Dry-run: preview how many new/updated sessions and messages will be added without modifying files
agent-vault sync --dry-run
agent-vault sync -d
agent-vault sync -a freebuff -d

# Sync only a specific agent (pi, opencode, agy, freebuff, hermes, codex)
agent-vault sync -a freebuff
agent-vault sync --agent pi

# Force re-collecting all sessions regardless of modification timestamp
agent-vault sync -f
```

---

### `agent-vault search <query>`
Performs instantaneous Full-Text Search across message bodies, titles, and workspaces using SQLite FTS5.

```bash
# Search for keywords across all sessions
agent-vault search "docker compose"

# Filter by message role (user, assistant, tool, thinking)
agent-vault search "git push" -r user          # Search only what you (user) asked
agent-vault search "syntax error" -r assistant # Search assistant explanations
agent-vault search "exit code 1" -r tool       # Search terminal/tool outputs
agent-vault search "complexity" -r thinking    # Search reasoning traces

# Filter by agent
agent-vault search "error" -a opencode
agent-vault search "mock_agents" -a freebuff

# Filter by machine name or machine ID
agent-vault search "bug fix" -m thinkpad

# Filter by workspace directory
agent-vault search "version" -w gridsight

# Filter by date range and export interactive HTML
agent-vault search "deploy" --since 2026-01-01 --until 2026-12-31 --html results.html

# Limit number of results (default: 20)
agent-vault search "refactor" -l 10
```

---

### `agent-vault list`
Lists stored conversation sessions in a clean tabular view.

```bash
# List most recent 25 sessions
agent-vault list

# Filter by agent
agent-vault list -a agy
agent-vault list -a freebuff

# Filter by machine or workspace
agent-vault list -m desktop -w /home/user/projects/my-app

# Show more results
agent-vault list -l 50
```

---

### `agent-vault show <id>`
Inspects or exports the full message transcript of a specific session.

```bash
# View human-friendly colored transcript in terminal
agent-vault show freebuff_my-thinkpad-7ca7_gridsight__2026-08-31T04-52-41.015Z

# Filter transcript by role (user, assistant, tool, thinking)
agent-vault show <session-id> -r user
agent-vault show <session-id> -r thinking

# Hide tool execution outputs to view a clean conversational dialog
agent-vault show <session-id> --no-tools

# Output raw normalized JSON (useful for piping into jq)
agent-vault show <session-id> --json

# Print session as Markdown to stdout
agent-vault show <session-id> -e md

agent-vault show <session-id> -e session_notes.md
```

---

### `agent-vault stats`
Displays total session and message counts broken down by agent and machine.

```bash
agent-vault stats
```

Output:
```text
🛡️  Agent Vault Statistics:
  Total Sessions: 396
  Total Messages: 17271
  Sessions by Agent:
    - pi: 173
    - opencode: 141
    - agy: 77
    - freebuff: 5
  Sessions by Machine:
    - my-thinkpad: 396
```

---

### `agent-vault push`
One-step automated synchronization:
1. Runs `sync` to extract any newly created local agent sessions.
2. Stages `data/` in Git.
3. Commits changes under `data/` only. Other staged files stay staged.
4. Runs `git push` even when no new data was collected, so retrying after a network failure sends the existing commit.

```bash
agent-vault push
```

---

### `agent-vault pull`
Pulls updates from remote machines via Git and automatically rebuilds the local SQLite FTS5 query index:

```bash
agent-vault pull
```

---

### `agent-vault reindex`
Rebuilds the local `.cache/vault.db` SQLite FTS5 database from the Git-tracked `data/sessions/` files. Useful after a manual `git pull` or branch checkout.

Readers see the previous index until the complete rebuild succeeds. If a session file is invalid, the command identifies it and leaves the previous index available.

```bash
agent-vault reindex
```

---

### `agent-vault web`
Starts the interactive Single-Page Web UI and fast REST API for human developer search:
- **Interactive Typeahead**: Debounced search (<50ms response on 250k+ messages) with instant local LRU caching.
- **Facet Filters**: Instant filtering by agent (`pi`, `opencode`, `agy`, `freebuff`, `hermes`, `codex`), role (`user`, `assistant`, `tool`), machine, workspace, and date range.
- **Conversation Inspector**: Full turn-by-turn chat history stream with markdown formatting, syntax highlighting, collapsible oversized tool logs, and one-click Markdown export.
- **Navigation**: Open a result with the keyboard or bookmark a session link. On narrow screens the transcript gets its own full-width view; Back returns to the selected result.
- **On-demand transcripts**: The viewer requests 25 messages at a time. Messages longer than 4,096 characters show a preview with a full-text button; Markdown downloads include the entire conversation.
- **Completely Offline**: Zero external CDN or internet dependencies; works seamlessly in air-gapped dev environments.

Open the UI at the server's own address. Both `web` and `serve` require same-origin browser requests; native CLI and MCP clients can connect without a browser Origin header.

```bash
# Start Web UI on default port 3333 (http://127.0.0.1:3333)
agent-vault web

# Start and automatically launch default browser
agent-vault web --port 8080 --open
```

---

### `agent-vault serve` (Dual-Mode MCP & Web UI)
Starts a unified server hosting both the Model Context Protocol (MCP) server for AI agents and the interactive Web UI for humans on the same port:

```bash
# Start on default port 3000 (127.0.0.1:3000)
agent-vault serve

# Custom port and host
agent-vault serve --port 3847 --host 0.0.0.0
```

#### Endpoints
- **Interactive Web UI**: `GET http://127.0.0.1:3000/`
- **Streamable HTTP MCP**: `POST http://127.0.0.1:3000/mcp`
- **Legacy SSE Endpoint**: `GET http://127.0.0.1:3000/sse`
- **High-Speed REST API**: `GET http://127.0.0.1:3000/api/search?q=...`
- **Health Check**: `GET http://127.0.0.1:3000/health`

#### MCP Tools
| Tool | Description |
| :--- | :--- |
| `vault_search` | Full-text search across agents, machines, roles, workspaces, and date ranges (SQLite FTS5, deduplicated per session). |
| `vault_get_session` | Retrieve turn-by-turn messages for an exact or unique partial/native session ID (with optional `role` and `noTools` filters). |
| `vault_list_workspaces` | List recorded project workspaces with session counts, active agents, and last updated timestamps. |
| `vault_list_sessions` | List recent sessions filtered by agent, machine, workspace, and limit. |
| `vault_get_stats` | Get aggregate session and message counts broken down by agent and machine. |
| `vault_sync` | Trigger local synchronization from installed AI agents into the vault database. |

Also exposes the `recall_solution` MCP prompt for recalling past troubleshooting steps, architectural decisions, and bug fixes.

#### Background Service Management (`systemd --user`)
When installed via `install.sh` on Linux with `systemd --user`, `agent-vault.service` is registered and started automatically:

```bash
systemctl --user status agent-vault
systemctl --user restart agent-vault
journalctl --user -u agent-vault -f
```

---

### 📦 Lifecycle Management & Maintenance

As historical sessions accumulate over months of AI agent usage, `agent-vault` provides native lifecycle management to keep Git and SQLite lightweight and fast:

#### `agent-vault archive`
Moves older conversation sessions out of `data/sessions/` into `data/archive/<agent>/` and removes them from the active SQLite FTS5 search index.

Archived sessions stay out of the active vault across `sync`, `sync --force`, and `push`. Source updates are saved in the archive; run `unarchive` to make a session searchable again. For `archive`, `unarchive`, and `prune`, a partial session ID must identify exactly one session; an exact ID takes precedence.

If an older sync recreated an active copy, sync skips that ID and continues. Run `agent-vault archive-conflicts` for a read-only comparison. `agent-vault archive-conflicts --apply-identical` keeps the archive and removes the active file and index entry **only for byte-identical pairs**. Different copies are left for manual comparison.

```bash
# Preview sessions older than 90 days that would be archived
agent-vault archive --before 90d --dry-run

# Archive all sessions older than 90 days (or specific date)
agent-vault archive --before 90d
agent-vault archive --before 2026-06-01

# Archive a specific session
agent-vault archive -s <session-id>
```

#### `agent-vault unarchive <session-id>`
Restores an archived session back into active `data/sessions/` and re-indexes it into SQLite.

```bash
agent-vault unarchive <session-id>
```

#### `agent-vault prune`
Trims oversized tool outputs (such as massive build logs, file listings, test runs) from older sessions while preserving all user and assistant prompts.

```bash
# Preview how many messages and MBs would be saved
agent-vault prune --older-than 30d --dry-run

# Trim oversized tool messages (>1500 chars) in sessions older than 30 days
agent-vault prune --older-than 30d --max-tool-chars 1500
```

#### `agent-vault vacuum`
Runs SQLite `VACUUM` to defragment the FTS5 full-text search index and reclaim unused disk space.

```bash
agent-vault vacuum
```

---

## 🏗️ Architecture & Data Model

```
[pi]    [opencode]    [agy]    [freebuff]    [hermes]    [codex]
  │         │           │          │            │           │
  └─────────┴───────────┴──────────┼────────────┴───────────┘
                                   ▼
            [Agent Adapters] (Normalization & Redaction)
                                   │
              ┌────────────────────┴────────────────────┐
              ▼                                         ▼
Git Canonical Layer                       Local Search Layer
data/sessions/<agent>/<session_id>.json   .cache/vault.db (SQLite FTS5)
(Version-controlled, shared across PCs)   (Ignored in git, local cache)
```

### Collision-Free Session ID Scheme
To prevent filename and database collisions when multiple machines work in parallel, every session ID embeds the machine identity and agent native ID:
```
<agent>_<machine_name>-<short_hash>_<native_id>
```
*Example:* `freebuff_ThinkPad-L560-7ca7_gridsight__2026-08-31T04-52-41.015Z`

---

## 🔒 Security & Privacy

All text ingested into `agent-vault` automatically runs through `sanitizeText()` in `src/core/sanitizer.ts`:
- **OpenAI API keys**: `sk-proj-...` -> `[REDACTED_API_KEY]`
- **Anthropic API keys**: `sk-ant-...` -> `[REDACTED_ANTHROPIC_KEY]`
- **GitHub Personal Tokens**: `ghp_...`, `gho_...` -> `[REDACTED_GITHUB_TOKEN]`
- **Google API keys**: `AIza...` -> `[REDACTED_GOOGLE_API_KEY]`
- **AWS Access Keys**: `AKIA...` -> `[REDACTED_AWS_KEY_ID]`
- **Authorization Headers**: `Bearer ...` -> `Bearer [REDACTED_BEARER_TOKEN]`

---

## 📄 License

MIT © [zzlee](https://github.com/zzlee)
