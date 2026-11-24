/**
 * Self-contained Single Page Application (HTML/CSS/JS) for Agent Vault Web UI.
 * Zero external CDN or asset dependencies - works 100% offline and air-gapped.
 */
export function renderWebUiHtml(): string {
  return `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Agent Vault • Cross-Agent Conversation Search</title>
  <style>
    :root {
      --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, "Fira Sans", "Droid Sans", "Helvetica Neue", sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
      
      /* Light Mode */
      --bg-body: #f8fafc;
      --bg-surface: #ffffff;
      --bg-surface-hover: #f1f5f9;
      --bg-surface-active: #e2e8f0;
      --bg-input: #ffffff;
      --bg-code: #f1f5f9;
      --border: #e2e8f0;
      --border-focus: #3b82f6;
      --text-main: #0f172a;
      --text-muted: #64748b;
      --text-subtle: #94a3b8;
      
      --role-user-bg: #eff6ff;
      --role-user-border: #bfdbfe;
      --role-user-text: #1e40af;
      --role-asst-bg: #ffffff;
      --role-asst-border: #e2e8f0;
      --role-asst-text: #0f172a;
      --role-tool-bg: #0f172a;
      --role-tool-border: #1e293b;
      --role-tool-text: #e2e8f0;
      --role-think-bg: #faf5ff;
      --role-think-border: #e9d5ff;
      --role-think-text: #7e22ce;
      
      --mark-bg: #fef08a;
      --mark-text: #854d0e;
      --shadow-sm: 0 1px 2px 0 rgb(0 0 0 / 0.05);
      --shadow-md: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1);
    }

    html.dark {
      /* Dark Mode */
      --bg-body: #090d16;
      --bg-surface: #0f172a;
      --bg-surface-hover: #1e293b;
      --bg-surface-active: #273548;
      --bg-input: #0b1120;
      --bg-code: #060a12;
      --border: #1e293b;
      --border-focus: #38bdf8;
      --text-main: #f8fafc;
      --text-muted: #94a3b8;
      --text-subtle: #64748b;
      
      --role-user-bg: #172554;
      --role-user-border: #1e3a8a;
      --role-user-text: #93c5fd;
      --role-asst-bg: #0f172a;
      --role-asst-border: #1e293b;
      --role-asst-text: #f1f5f9;
      --role-tool-bg: #050811;
      --role-tool-border: #1e293b;
      --role-tool-text: #cbd5e1;
      --role-think-bg: #2e1065;
      --role-think-border: #581c87;
      --role-think-text: #d8b4fe;
      
      --mark-bg: #854d0e;
      --mark-text: #fef08a;
      --shadow-sm: 0 1px 3px 0 rgb(0 0 0 / 0.3);
      --shadow-md: 0 4px 8px -1px rgb(0 0 0 / 0.4);
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: var(--font-sans);
      background-color: var(--bg-body);
      color: var(--text-main);
      height: 100vh;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    /* Top Bar */
    header {
      height: 54px;
      min-height: 54px;
      background-color: var(--bg-surface);
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 1.25rem;
      z-index: 20;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      font-weight: 700;
      font-size: 1.1rem;
      color: var(--text-main);
      text-decoration: none;
    }
    .brand-icon {
      font-size: 1.3rem;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .brand-version {
      font-size: 0.75rem;
      font-weight: 600;
      background: var(--bg-surface-hover);
      color: var(--text-muted);
      padding: 0.15rem 0.45rem;
      border-radius: 4px;
      border: 1px solid var(--border);
    }
    .header-stats {
      display: flex;
      align-items: center;
      gap: 1.25rem;
      font-size: 0.82rem;
      color: var(--text-muted);
    }
    .stat-item {
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }
    .stat-num {
      font-weight: 700;
      color: var(--text-main);
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .btn-icon {
      background: var(--bg-surface-hover);
      border: 1px solid var(--border);
      color: var(--text-muted);
      width: 32px;
      height: 32px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-size: 0.95rem;
      transition: all 0.15s ease;
    }
    .btn-icon:hover {
      background: var(--bg-surface-active);
      color: var(--text-main);
    }

    /* Main Container (Split Panes) */
    .workspace-layout {
      flex: 1;
      display: flex;
      height: calc(100vh - 54px);
      overflow: hidden;
    }

    /* Left Sidebar: Search & Results */
    .sidebar-pane {
      width: 440px;
      min-width: 380px;
      max-width: 580px;
      background-color: var(--bg-surface);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      height: 100%;
      resize: horizontal;
      overflow: hidden;
    }
    .search-section {
      padding: 1rem 1.15rem 0.75rem;
      border-bottom: 1px solid var(--border);
      background-color: var(--bg-surface);
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .search-input-wrapper {
      position: relative;
      display: flex;
      align-items: center;
    }
    .search-input {
      width: 100%;
      height: 40px;
      padding: 0 2.4rem 0 2.4rem;
      background-color: var(--bg-input);
      border: 1.5px solid var(--border);
      border-radius: 8px;
      color: var(--text-main);
      font-size: 0.95rem;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .search-input:focus {
      border-color: var(--border-focus);
      box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
    }
    .search-icon-left {
      position: absolute;
      left: 0.75rem;
      color: var(--text-subtle);
      font-size: 1rem;
      pointer-events: none;
    }
    .search-clear-btn {
      position: absolute;
      right: 0.65rem;
      background: none;
      border: none;
      color: var(--text-subtle);
      cursor: pointer;
      font-size: 1.1rem;
      padding: 0.2rem;
      display: none;
      border-radius: 4px;
    }
    .search-clear-btn:hover { color: var(--text-main); }
    .search-spinner {
      position: absolute;
      right: 0.75rem;
      width: 16px;
      height: 16px;
      border: 2px solid var(--text-subtle);
      border-top-color: transparent;
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
      display: none;
    }
    @keyframes spin { to { transform: rotate(360deg); } }

    /* Filters */
    .filter-pills-row {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      overflow-x: auto;
      padding-bottom: 0.2rem;
      scrollbar-width: none;
    }
    .filter-pills-row::-webkit-scrollbar { display: none; }
    .pill {
      font-size: 0.75rem;
      font-weight: 600;
      padding: 0.25rem 0.6rem;
      border-radius: 6px;
      background: var(--bg-surface-hover);
      border: 1px solid var(--border);
      color: var(--text-muted);
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.15s ease;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
    }
    .pill:hover {
      background: var(--bg-surface-active);
      color: var(--text-main);
    }
    .pill.active {
      background: #2563eb;
      color: #ffffff;
      border-color: #2563eb;
    }
    .sub-filters-row {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .sub-select, .sub-input {
      flex: 1 1 0;
      min-width: 0;
      height: 28px;
      font-size: 0.76rem;
      background: var(--bg-input);
      border: 1px solid var(--border);
      color: var(--text-main);
      border-radius: 5px;
      padding: 0 0.45rem;
      outline: none;
    }
    .sub-select:focus, .sub-input:focus { border-color: var(--border-focus); }

    /* Results Header / Tabs */
    .results-meta-bar {
      padding: 0.6rem 1.15rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--border);
      background-color: var(--bg-surface);
      font-size: 0.8rem;
      color: var(--text-muted);
    }
    .results-count {
      font-weight: 600;
      color: var(--text-main);
    }
    .pagination-mini {
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }
    .page-btn {
      background: var(--bg-surface-hover);
      border: 1px solid var(--border);
      color: var(--text-main);
      padding: 0.2rem 0.45rem;
      border-radius: 4px;
      font-size: 0.72rem;
      cursor: pointer;
    }
    .page-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    /* Results Scroll Area */
    .results-list-container {
      flex: 1;
      overflow-y: auto;
      background-color: var(--bg-body);
      padding: 0.65rem;
      display: flex;
      flex-direction: column;
      gap: 0.55rem;
    }
    .result-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0.85rem;
      cursor: pointer;
      transition: all 0.15s cubic-bezier(0.4, 0, 0.2, 1);
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }
    .result-card:hover {
      background: var(--bg-surface-hover);
      border-color: var(--border-focus);
      transform: translateY(-1px);
      box-shadow: var(--shadow-sm);
    }
    .result-card.selected {
      border-color: #3b82f6;
      background: var(--bg-surface-active);
      box-shadow: 0 0 0 1px #3b82f6;
    }
    .card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .badge-agent {
      font-size: 0.68rem;
      font-weight: 700;
      text-transform: uppercase;
      padding: 0.15rem 0.45rem;
      border-radius: 4px;
      color: #fff;
    }
    .badge-agent.pi { background-color: #f97316; }
    .badge-agent.opencode { background-color: #10b981; }
    .badge-agent.agy { background-color: #0284c7; }
    .badge-agent.freebuff { background-color: #8b5cf6; }
    .badge-agent.hermes { background-color: #f43f5e; }
    .badge-agent.codex { background-color: #0d9488; }
    
    .badge-role {
      font-size: 0.65rem;
      font-weight: 600;
      padding: 0.12rem 0.35rem;
      border-radius: 4px;
      background: var(--bg-surface-hover);
      color: var(--text-muted);
      border: 1px solid var(--border);
    }
    .badge-role.thinking {
      background: rgba(168, 85, 247, 0.15);
      color: #c084fc;
      border-color: rgba(168, 85, 247, 0.3);
    }
    .card-date {
      font-size: 0.72rem;
      color: var(--text-subtle);
    }
    .card-title {
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--text-main);
      line-height: 1.35;
      overflow: hidden;
      text-overflow: ellipsis;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .card-workspace {
      font-size: 0.72rem;
      color: var(--text-muted);
      font-family: var(--font-mono);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .card-snippet {
      font-size: 0.8rem;
      color: var(--text-muted);
      line-height: 1.4;
      background: var(--bg-code);
      padding: 0.4rem 0.6rem;
      border-radius: 6px;
      border: 1px solid var(--border);
      font-family: var(--font-mono);
      overflow: hidden;
      word-break: break-word;
    }
    mark {
      background-color: var(--mark-bg);
      color: var(--mark-text);
      font-weight: 600;
      border-radius: 2px;
      padding: 0 0.15rem;
    }

    /* Right Viewer Pane */
    .viewer-pane {
      flex: 1;
      background-color: var(--bg-body);
      display: flex;
      flex-direction: column;
      height: 100%;
      overflow: hidden;
    }
    .session-header-bar {
      min-height: 64px;
      background-color: var(--bg-surface);
      border-bottom: 1px solid var(--border);
      padding: 0.85rem 1.5rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1.5rem;
      z-index: 10;
    }
    .session-title-group {
      flex: 1;
      overflow: hidden;
    }
    .session-title {
      font-size: 1.05rem;
      font-weight: 700;
      color: var(--text-main);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      margin-bottom: 0.25rem;
    }
    .session-meta-tags {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      font-size: 0.75rem;
      color: var(--text-muted);
      flex-wrap: wrap;
    }
    .session-action-btns {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .btn-action {
      font-size: 0.78rem;
      font-weight: 600;
      padding: 0.4rem 0.75rem;
      border-radius: 6px;
      background: var(--bg-surface-hover);
      border: 1px solid var(--border);
      color: var(--text-main);
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.35rem;
      transition: all 0.15s ease;
    }
    .btn-action:hover {
      background: var(--bg-surface-active);
    }
    .btn-action.active {
      background: #3b82f6;
      color: #fff;
      border-color: #3b82f6;
    }

    /* Messages Stream */
    #transcript-pager:not([hidden]) {
      display: flex; justify-content: center; align-items: center; gap: .75rem;
      border-top: 1px solid var(--border); padding: .5rem; font-size: .85rem;
    }
    #transcript-pager button:disabled { cursor: default; opacity: .45; }
    .messages-stream-container {
      flex: 1;
      overflow-y: auto;
      min-height: 0;
      padding: 1.5rem 2rem;
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }
    .message-item {
      display: flex;
      flex-direction: column;
      flex-shrink: 0;
      min-height: min-content;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid var(--border);
      box-shadow: var(--shadow-sm);
    }
    .message-item.role-user {
      border-color: var(--role-user-border);
      background-color: var(--role-user-bg);
    }
    .message-item.role-assistant {
      border-color: var(--role-asst-border);
      background-color: var(--role-asst-bg);
    }
    .message-item.role-tool {
      border-color: var(--role-tool-border);
      background-color: var(--role-tool-bg);
    }
    .message-item.role-thinking {
      border-color: var(--role-think-border);
      background-color: var(--role-think-bg);
    }
    .message-meta-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.5rem 1rem;
      border-bottom: 1px solid var(--border);
      font-size: 0.75rem;
      background: rgba(0, 0, 0, 0.03);
      cursor: pointer;
      user-select: none;
      transition: background 0.15s ease;
    }
    .message-meta-header:hover {
      background: rgba(0, 0, 0, 0.06);
    }
    html.dark .message-meta-header {
      background: rgba(255, 255, 255, 0.03);
    }
    html.dark .message-meta-header:hover {
      background: rgba(255, 255, 255, 0.06);
    }
    .message-header-right {
      display: flex;
      align-items: center;
      gap: 0.65rem;
    }
    .btn-msg-collapse {
      background: none;
      border: 1px solid transparent;
      color: var(--text-subtle);
      font-size: 0.7rem;
      padding: 0.15rem 0.35rem;
      border-radius: 4px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.2rem;
      transition: all 0.15s ease;
    }
    .btn-msg-collapse:hover {
      background: var(--bg-surface-active);
      color: var(--text-main);
      border-color: var(--border);
    }
    .collapse-icon {
      display: inline-block;
      transition: transform 0.2s ease;
      font-size: 0.65rem;
    }
    .message-item.is-collapsed .collapse-icon {
      transform: rotate(180deg);
    }

    /* Message body collapsed state: 只留前幾句並漸層淡出 */
    .message-item.is-collapsed .message-body {
      max-height: 4.8rem;
      overflow: hidden;
      position: relative;
      cursor: pointer;
      mask-image: linear-gradient(180deg, #000 55%, transparent 100%);
      -webkit-mask-image: linear-gradient(180deg, #000 55%, transparent 100%);
    }
    .message-item.is-collapsed .message-body:hover {
      opacity: 0.9;
    }

    /* 收合時底部出現的展開條 */
    .msg-collapse-bar {
      display: none;
      padding: 0.35rem 1rem;
      background: rgba(0, 0, 0, 0.04);
      border-top: 1px dashed var(--border);
      font-size: 0.74rem;
      font-weight: 600;
      color: #38bdf8;
      cursor: pointer;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
      transition: all 0.15s ease;
      user-select: none;
    }
    html.dark .msg-collapse-bar {
      background: rgba(255, 255, 255, 0.03);
    }
    .msg-collapse-bar:hover {
      background: rgba(56, 189, 248, 0.12);
      text-decoration: underline;
    }
    .message-item.is-collapsed .msg-collapse-bar {
      display: flex;
    }

    .message-role-label {
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .role-user .message-role-label { color: var(--role-user-text); }
    .role-assistant .message-role-label { color: #38bdf8; }
    .role-tool .message-role-label { color: #a855f7; }
    .role-thinking .message-role-label { color: var(--role-think-text); }

    .message-body {
      padding: 1rem;
      font-size: 0.92rem;
      line-height: 1.65;
      color: var(--text-main);
      overflow-x: auto;
      word-break: break-word;
    }
    .role-tool .message-body {
      font-family: var(--font-mono);
      font-size: 0.82rem;
      color: var(--role-tool-text);
      line-height: 1.45;
      white-space: pre-wrap;
    }

    /* Markdown styling inside assistant message */
    .message-body pre {
      background: var(--bg-code);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 0.85rem;
      overflow-x: auto;
      font-family: var(--font-mono);
      font-size: 0.85rem;
      margin: 0.6rem 0;
    }
    .message-body code {
      font-family: var(--font-mono);
      font-size: 0.85em;
      background: var(--bg-code);
      padding: 0.15rem 0.35rem;
      border-radius: 4px;
      border: 1px solid var(--border);
    }
    .message-body p { margin-bottom: 0.65rem; }
    .message-body p:last-child { margin-bottom: 0; }
    .message-body ul, .message-body ol { margin: 0.5rem 0 0.5rem 1.4rem; }

    /* Empty States */
    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100%;
      color: var(--text-muted);
      text-align: center;
      padding: 2rem;
      gap: 0.75rem;
    }
    .empty-icon { font-size: 2.8rem; }
    .empty-title { font-size: 1.15rem; font-weight: 700; color: var(--text-main); }
    .empty-desc { font-size: 0.85rem; max-width: 320px; line-height: 1.5; }
    body { height: 100dvh; }
    .workspace-layout, .viewer-pane { min-width: 0; min-height: 0; }
    .result-card { text-align: left; font: inherit; color: inherit; flex-shrink: 0; }
    :focus-visible { outline: 2px solid var(--border-focus); outline-offset: 2px; }
    .session-header-bar, .session-action-btns { flex-wrap: wrap; }
    .session-title-group { min-width: min(100%, 14rem); }
    #viewer-workspace { overflow-wrap: anywhere; }
    #back-results { display: none; }
    @media (max-width: 800px) {
      .header-stats { display: none; }
      .sidebar-pane { width: 100% !important; min-width: 0; max-width: none; resize: none; }
      .viewer-pane { display: none; }
      body.viewing-session .sidebar-pane { display: none; }
      body.viewing-session .viewer-pane { display: flex; }
      #back-results { display: block; align-self: start; margin: .5rem .75rem; }
      .session-header-bar { padding: .6rem .75rem; gap: .5rem; }
      .session-title-group { flex-basis: 100%; }
      .messages-stream-container { padding: .75rem; }
      .pill, .sub-select, .sub-input, .page-btn, .btn-action { min-height: 32px; }
    }
  </style>
</head>
<body>
  <!-- Header -->
  <header>
    <div class="brand">
      <span class="brand-icon">🛡️</span>
      <span>Agent Vault</span>
      <span class="brand-version">v1.2.0</span>
    </div>

    <div class="header-stats">
      <div class="stat-item">
        <span>Messages:</span>
        <span class="stat-num" id="stat-messages">-</span>
      </div>
      <div class="stat-item">
        <span>Sessions:</span>
        <span class="stat-num" id="stat-sessions">-</span>
      </div>
      <div class="stat-item">
        <span>Agents:</span>
        <span class="stat-num" id="stat-agents">-</span>
      </div>
    </div>

    <div class="header-actions">
      <button class="btn-icon" id="theme-toggle" title="Toggle Dark / Light theme">🌓</button>
    </div>
  </header>

  <!-- Workspace Split Panes -->
  <div class="workspace-layout">
    <!-- Left Sidebar -->
    <aside class="sidebar-pane">
      <div class="search-section">
        <div class="search-input-wrapper">
          <span class="search-icon-left">🔍</span>
          <input type="text" id="search-input" class="search-input" aria-label="Search conversations" placeholder="Search conversations across all agents..." autocomplete="off" />
          <button id="search-clear" class="search-clear-btn" title="Clear search">×</button>
          <div id="search-spinner" class="search-spinner"></div>
        </div>

        <!-- Filter Pills for Agents -->
        <div class="filter-pills-row" id="agent-filters">
          <button class="pill active" data-agent="">All Agents</button>
          <button class="pill" data-agent="pi">pi</button>
          <button class="pill" data-agent="opencode">opencode</button>
          <button class="pill" data-agent="agy">agy</button>
          <button class="pill" data-agent="freebuff">freebuff</button>
          <button class="pill" data-agent="hermes">hermes</button>
          <button class="pill" data-agent="codex">codex</button>
        </div>

        <!-- Secondary Filters: Role, Machine, Workspace -->
        <div class="sub-filters-row">
          <select id="role-filter" class="sub-select" aria-label="Filter search matches by role" title="Enter search text to filter matches by role" disabled>
            <option value="">All Roles</option>
            <option value="user">User</option>
            <option value="assistant">Assistant</option>
            <option value="thinking">Thinking (CoT)</option>
            <option value="tool">Tool</option>
          </select>

          <select id="machine-filter" class="sub-select" title="Filter by machine">
            <option value="">All Machines</option>
          </select>

          <input type="text" id="workspace-filter" class="sub-input" aria-label="Filter by workspace" placeholder="Filter workspace..." />
        </div>
      </div>

      <!-- Results Meta & Pager -->
      <div class="results-meta-bar">
        <span class="results-count" id="results-count-label" role="status">Loading sessions...</span>
        <div class="pagination-mini" id="pagination-controls" style="display: none;">
          <button class="page-btn" id="page-prev" disabled>◀ Prev</button>
          <span id="page-indicator">1 / 1</span>
          <button class="page-btn" id="page-next" disabled>Next ▶</button>
        </div>
      </div>

      <!-- Results List -->
      <div class="results-list-container" id="results-container">
        <!-- Result Cards Rendered Here -->
      </div>
    </aside>

    <!-- Right Viewer Pane -->
    <main class="viewer-pane">
      <button id="back-results" class="btn-action">← Back to results</button>
      <div class="session-header-bar" id="viewer-header" style="display: none;">
        <div class="session-title-group">
          <h2 class="session-title" id="viewer-title">-</h2>
          <div class="session-meta-tags">
            <span class="badge-agent" id="viewer-agent">pi</span>
            <span id="viewer-machine">-</span>
            <span>•</span>
            <span id="viewer-workspace" style="font-family: var(--font-mono);">-</span>
            <span>•</span>
            <span id="viewer-date">-</span>
            <span>•</span>
            <span id="viewer-msgcount">- msgs</span>
          </div>
        </div>

        <div class="session-action-btns">
          <button class="btn-action" id="btn-toggle-collapse" title="收合或展開所有長對話訊息 (只保留前幾句)">
            <span>🗜️ 收合全部</span>
          </button>
          <button class="btn-action" id="btn-toggle-tools" title="Toggle Tool outputs on/off">
            <span>⚙️ Tools</span>
          </button>
          <button class="btn-action" id="btn-copy-id" title="Copy Session ID">
            <span>📋 Copy ID</span>
          </button>
          <button class="btn-action" id="btn-export-md" title="Export as Markdown">
            <span>⬇ Markdown</span>
          </button>
        </div>
      </div>

      <div class="messages-stream-container" id="messages-container">
        <div class="empty-state">
          <div class="empty-icon">💬</div>
          <div class="empty-title">Select a session or search</div>
          <div class="empty-desc">Explore chat histories, tool executions, and solutions across all machines and agents.</div>
        </div>
      </div>
      <nav id="transcript-pager" aria-label="Conversation pages" hidden>
        <button class="btn-action" id="transcript-prev">← Previous</button>
        <span role="status" id="transcript-range"></span>
        <button class="btn-action" id="transcript-next">Next →</button>
      </nav>
    </main>
  </div>

  <script>
    // State management
    const state = {
      query: '',
      agent: '',
      role: '',
      machine: '',
      workspace: '',
      page: 1,
      pageSize: 20,
      totalPages: 1,
      totalCount: 0,
      activeSessionId: null,
      hideTools: false,
      collapseAll: false,
      currentSessionData: null,
      lruCache: new Map(), // queryKey -> { data, timestamp }
      activeAbortController: null,
      sessionController: null,
    };

    // DOM Elements
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear');
    const searchSpinner = document.getElementById('search-spinner');
    const agentFilters = document.getElementById('agent-filters');
    const roleFilter = document.getElementById('role-filter');
    const machineFilter = document.getElementById('machine-filter');
    const workspaceFilter = document.getElementById('workspace-filter');
    const resultsContainer = document.getElementById('results-container');
    const resultsCountLabel = document.getElementById('results-count-label');
    const paginationControls = document.getElementById('pagination-controls');
    const pagePrev = document.getElementById('page-prev');
    const pageNext = document.getElementById('page-next');
    const pageIndicator = document.getElementById('page-indicator');
    
    const viewerHeader = document.getElementById('viewer-header');
    const viewerTitle = document.getElementById('viewer-title');
    const viewerAgent = document.getElementById('viewer-agent');
    const viewerMachine = document.getElementById('viewer-machine');
    const viewerWorkspace = document.getElementById('viewer-workspace');
    const viewerDate = document.getElementById('viewer-date');
    const viewerMsgCount = document.getElementById('viewer-msgcount');
    const messagesContainer = document.getElementById('messages-container');
    const btnToggleCollapse = document.getElementById('btn-toggle-collapse');
    const btnToggleTools = document.getElementById('btn-toggle-tools');
    const btnCopyId = document.getElementById('btn-copy-id');
    const btnExportMd = document.getElementById('btn-export-md');
    const themeToggle = document.getElementById('theme-toggle');
    const compactView = window.matchMedia('(max-width: 800px)');
    const backResults = document.getElementById('back-results');

    // Stats
    async function loadStats() {
      try {
        const res = await fetch('/api/stats');
        if (!res.ok) return;
        const data = await res.json();
        document.getElementById('stat-agents').textContent = Object.keys(data.agents || {}).length;
        document.getElementById('stat-messages').textContent = (data.totalMessages || 0).toLocaleString();
        document.getElementById('stat-sessions').textContent = (data.totalSessions || 0).toLocaleString();
        
        if (data.machines) {
          const mList = Array.isArray(data.machines) ? data.machines : Object.keys(data.machines);
          for (const m of mList) {
            const name = typeof m === 'object' ? (m.machineName || m.machineId) : m;
            machineFilter.add(new Option(name, name));
          }
        }
      } catch (err) {
        console.error('Failed to load stats:', err);
      }
    }

    // Debounce helper
    function debounce(fn, delay = 200) {
      let timer = null;
      return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), delay);
      };
    }

    function getCacheKey() {
      return JSON.stringify({
        q: state.query,
        agent: state.agent,
        role: state.role,
        machine: state.machine,
        ws: state.workspace,
        page: state.page,
      });
    }

    async function executeSearch() {
      roleFilter.disabled = !state.query.trim();
      roleFilter.title = roleFilter.disabled ? 'Enter search text to filter matches by role' : 'Filter search matches by role';
      if (roleFilter.disabled) state.role = roleFilter.value = '';
      if (state.activeAbortController) {
        state.activeAbortController.abort();
      }
      const controller = state.activeAbortController = new AbortController();
      searchClear.style.display = state.query ? 'block' : 'none';

      const cacheKey = getCacheKey();
      if (state.lruCache.has(cacheKey)) {
        searchSpinner.style.display = 'none';
        renderSearchResults(state.lruCache.get(cacheKey));
        return;
      }

      searchSpinner.style.display = 'block';
      searchClear.style.display = 'none';
      resultsCountLabel.textContent = 'Loading results…';
      paginationControls.style.display = 'none';

      try {
        const params = new URLSearchParams();
        if (state.query.trim()) params.set('q', state.query.trim());
        if (state.agent) params.set('agent', state.agent);
        if (state.role) params.set('role', state.role);
        if (state.machine) params.set('machine', state.machine);
        if (state.workspace.trim()) params.set('workspace', state.workspace.trim());
        params.set('page', state.page.toString());
        params.set('limit', state.pageSize.toString());

        const endpoint = state.query.trim() ? '/api/search' : '/api/sessions';
        const res = await fetch(\`\${endpoint}?\${params.toString()}\`, {
          signal: state.activeAbortController.signal,
        });

        if (!res.ok) throw new Error('Search failed');
        const data = await res.json();
        if (controller.signal.aborted || getCacheKey() !== cacheKey) return;

        // Put in LRU Cache (limit 40)
        if (state.lruCache.size > 40) {
          const firstKey = state.lruCache.keys().next().value;
          state.lruCache.delete(firstKey);
        }
        state.lruCache.set(cacheKey, data);

        renderSearchResults(data);
      } catch (err) {
        if (err.name === 'AbortError') return;
        resultsCountLabel.textContent = 'Results unavailable';
        resultsContainer.innerHTML = '<div class="empty-state"><div class="empty-title">Could not load results</div><button class="btn-action" id="retry-search">Try again</button></div>';
        document.getElementById('retry-search').onclick = executeSearch;
      } finally {
        if (!controller.signal.aborted) {
          searchSpinner.style.display = 'none';
          searchClear.style.display = state.query ? 'block' : 'none';
        }
      }
    }

    const debouncedSearch = debounce(() => {
      state.page = 1;
      executeSearch();
    }, 200);

    function renderSearchResults(data) {
      resultsContainer.scrollTop = 0;
      const items = data.results || data.sessions || [];
      state.totalCount = data.total || 0;
      state.totalPages = data.totalPages || 1;

      // Update Header
      if (state.query.trim()) {
        resultsCountLabel.textContent = \`\${state.totalCount.toLocaleString()} conversations\`;
      } else {
        resultsCountLabel.textContent = \`\${state.totalCount.toLocaleString()} sessions\`;
      }

      // Update Pagination
      if (state.totalPages > 1) {
        paginationControls.style.display = 'flex';
        pageIndicator.textContent = \`\${state.page} / \${state.totalPages}\`;
        pagePrev.disabled = state.page <= 1;
        pageNext.disabled = state.page >= state.totalPages;
      } else {
        paginationControls.style.display = 'none';
      }

      if (items.length === 0) {
        const filtered = state.query || state.agent || state.machine || state.workspace;
        resultsContainer.innerHTML = \`
          <div class="empty-state">
            <div class="empty-icon">🔍</div>
            <div class="empty-title">\${filtered ? 'No conversations match' : 'No sessions indexed yet'}</div>
            <div class="empty-desc">\${filtered ? 'Try a different keyword or clear your filters.' : 'Run agent-vault sync to index local conversations, then refresh this page.'}</div>
            \${filtered ? '<button class="btn-action" id="reset-search">Clear search and filters</button>' : ''}
          </div>\`;
        if (filtered) document.getElementById('reset-search').onclick = () => {
          state.query = searchInput.value = '';
          state.workspace = workspaceFilter.value = '';
          state.machine = machineFilter.value = '';
          agentFilters.querySelector('[data-agent=""]').click();
          searchInput.focus();
        };
        return;
      }

      resultsContainer.innerHTML = items.map((item) => {
        const sessionId = item.sessionId || item.id;
        const agent = escapeHtml(item.agent || 'pi');
        const title = escapeHtml(item.title || '(untitled)');
        const dateStr = (item.updatedAt || '').replace('T', ' ').slice(0, 16);
        const workspace = item.workspace ? item.workspace.split('/').filter(Boolean).slice(-2).join('/') : '';
        const role = item.role ? \`<span class="badge-role \${escapeHtml(item.role)}">\${item.role === 'thinking' ? '🧠 thinking' : escapeHtml(item.role)}</span>\` : '';
        const matches = item.matchCount > 1 ? \`<span class="badge-role">\${Number(item.matchCount)} matches</span>\` : '';
        const isSelected = state.activeSessionId === sessionId;

        return \`
          <button type="button" class="result-card \${isSelected ? 'selected' : ''}" aria-current="\${isSelected}" data-session-id="\${escapeHtml(sessionId)}">
            <span class="card-top">
              <span style="display:flex; align-items:center; gap:0.4rem;">
                <span class="badge-agent \${agent}">\${agent}</span>
                \${role}
                \${matches}
              </span>
              <span class="card-date">\${escapeHtml(dateStr)}</span>
            </span>
            <span class="card-title">\${title}</span>
            \${workspace ? \`<span class="card-workspace">📁 \${escapeHtml(workspace)}</span>\` : ''}
            \${item.snippet ? \`<span class="card-snippet">\${escapeHtml(item.snippet).replaceAll('&lt;mark&gt;', '<mark>').replaceAll('&lt;/mark&gt;', '</mark>')}</span>\` : ''}
          </button>
        \`;
      }).join('');

      // Auto-select first item if none active
      if (!compactView.matches && !location.hash && !state.activeSessionId && items.length > 0) {
        const firstId = items[0].sessionId || items[0].id;
        loadSession(firstId);
      }
    }

    const transcriptPageSize = 25;
    const pager = document.getElementById('transcript-pager');
    const prevMessages = document.getElementById('transcript-prev');
    const nextMessages = document.getElementById('transcript-next');
    prevMessages.onclick = () => loadSession(state.activeSessionId, Math.max(0, state.currentSessionData.offset - transcriptPageSize));
    nextMessages.onclick = () => loadSession(state.activeSessionId, state.currentSessionData.nextOffset);

    async function loadSession(sessionId, offset = 0) {
      if (!sessionId) return;
      state.sessionController?.abort();
      const controller = state.sessionController = new AbortController();
      state.activeSessionId = sessionId;
      state.currentSessionData = null;

      // Update card selection highlight
      document.querySelectorAll('.result-card').forEach(card => {
        card.classList.toggle('selected', card.dataset.sessionId === sessionId);
        card.setAttribute('aria-current', String(card.dataset.sessionId === sessionId));
      });

      viewerHeader.style.display = 'none';
      pager.hidden = true;
      messagesContainer.scrollTop = 0;
      messagesContainer.innerHTML = '<div class="empty-state" role="status">Loading conversation…</div>';

      try {
        const params = new URLSearchParams({ offset, limit: transcriptPageSize, noTools: state.hideTools });
        const res = await fetch(\`/api/sessions/\${encodeURIComponent(sessionId)}?\${params}\`, { signal: controller.signal });
        if (!res.ok) throw new Error('Session not found');
        const data = await res.json();
        if (controller.signal.aborted) return;
        state.currentSessionData = data;
        viewerHeader.style.display = 'flex';
        renderSessionView(data);
      } catch (err) {
        if (controller.signal.aborted) return;
        messagesContainer.innerHTML = '<div class="empty-state"><div class="empty-title" role="alert">Could not load this conversation</div><button class="btn-action" id="retry-session">Try again</button></div>';
        document.getElementById('retry-session').onclick = () => loadSession(sessionId, offset);
      }
    }

    function renderSessionView(data) {
      const s = data.session;
      viewerTitle.textContent = s.title || '(untitled)';
      viewerAgent.className = \`badge-agent \${s.agent}\`;
      viewerAgent.textContent = s.agent;
      viewerMachine.textContent = s.machineName || s.machineId || 'local';
      viewerWorkspace.textContent = s.workspace || 'N/A';
      viewerDate.textContent = (s.updatedAt || '').replace('T', ' ').slice(0, 16);
      viewerMsgCount.textContent = \`\${s.messageCount} msgs\`;
      pager.hidden = data.offset === 0 && data.nextOffset === null;
      prevMessages.disabled = data.offset === 0;
      nextMessages.disabled = data.nextOffset === null;
      document.getElementById('transcript-range').textContent = data.messages.length
        ? \`Messages \${data.offset + 1}–\${data.offset + data.messages.length}\` : 'No messages';

      const isToolMsg = (m) => m.role === 'tool' || (typeof m.content === 'string' && m.content.startsWith('[Tool Call:'));
      const visibleMsgs = data.messages;

      if (visibleMsgs.length === 0) {
        messagesContainer.innerHTML = \`<div class="empty-state"><div class="empty-title">No messages to display</div></div>\`;
        return;
      }

      messagesContainer.innerHTML = visibleMsgs.map((m, idx) => {
        const rawRole = (m.role || '').toLowerCase();
        const isTool = isToolMsg(m);
        const isUser = rawRole === 'user';
        const isThinking = rawRole === 'thinking' || (!isUser && !isTool && typeof m.content === 'string' && m.content.startsWith('[Reasoning]'));
        const isAsst = !isUser && !isTool && !isThinking;
        const displayRole = isTool ? 'tool' : isThinking ? 'thinking' : rawRole;
        const time = m.timestamp ? m.timestamp.replace('T', ' ').slice(11, 19) : '';
        const step = m.stepIndex != null ? \`#\${m.stepIndex}\` : '';
        
        let bodyHtml = '';
        if (isTool) {
          bodyHtml = escapeHtml(m.content);
        } else if (isThinking) {
          let cleanThinking = typeof m.content === 'string' ? m.content : '';
          if (cleanThinking.startsWith('[Reasoning]')) {
            cleanThinking = cleanThinking.replace('[Reasoning]', '').trim();
          }
          bodyHtml = formatMarkdown(cleanThinking);
        } else {
          bodyHtml = formatMarkdown(m.content);
        }

        const roleLabel = isUser ? '👤 User' : isThinking ? '🧠 Thinking' : isAsst ? '🤖 Assistant' : (rawRole === 'tool' ? '⚙️ Tool Output' : '⚙️ Tool Call');

        const contentStr = typeof m.content === 'string' ? m.content : '';
        const isCollapsible = contentStr.length > 140 || contentStr.split(String.fromCharCode(10)).length > 3;
        const isCollapsed = isCollapsible && (state.collapseAll || (isTool && contentStr.length > 300));
        const lineCount = contentStr.split(String.fromCharCode(10)).length;
        const charCount = contentStr.length;

        return \`
          <div class="message-item role-\${displayRole} \${isCollapsed ? 'is-collapsed' : ''}" data-collapsible="\${isCollapsible ? 'true' : 'false'}">
            <div class="message-meta-header" \${isCollapsible ? 'onclick="toggleMessageCollapse(this.closest(\\\'.message-item\\\'))"' : ''}>
              <div style="display:flex; align-items:center; gap:0.5rem;">
                <span class="message-role-label">\${roleLabel}</span>
                \${step ? \`<span style="color:var(--text-subtle)">\${step}</span>\` : ''}
              </div>
              <div class="message-header-right">
                <span style="color:var(--text-subtle)">\${time}</span>
                \${isCollapsible ? \`
                  <button class="btn-msg-collapse" onclick="event.stopPropagation(); toggleMessageCollapse(this.closest(\\\'.message-item\\\'))" title="收合或展開此訊息">
                    <span class="collapse-icon">▲</span>
                  </button>
                \` : ''}
              </div>
            </div>
             <div class="message-body" onclick="onMessageBodyClick(this)">\${bodyHtml}</div>
             \${m.truncated ? \`<button class="btn-action" data-full-index="\${idx}">Load full message</button>\` : ''}
            \${isCollapsible ? \`
              <div class="msg-collapse-bar" onclick="toggleMessageCollapse(this.closest(\\\'.message-item\\\'))">
                <span>▶ 展開完整內容 (\${lineCount} 行 / \${charCount.toLocaleString()} 字)</span>
              </div>
            \` : ''}
          </div>
        \`;
      }).join('');
    }

    messagesContainer.addEventListener('click', async event => {
      const button = event.target.closest('[data-full-index]');
      if (!button) return;
      const data = state.currentSessionData;
      const m = data.messages[Number(button.dataset.fullIndex)];
      const signal = state.sessionController.signal;
      button.disabled = true;
      button.textContent = 'Loading…';
      try {
        const res = await fetch('/api/sessions/' + encodeURIComponent(data.session.id) + '?' + new URLSearchParams({ message: m.id }), { signal });
        if (!res.ok) throw new Error();
        const { content } = await res.json();
        if (signal.aborted) return;
        const item = button.closest('.message-item');
        const body = item.querySelector('.message-body');
        // Full logs can be many MB: render one text node rather than parsing every line as Markdown.
        body.textContent = content;
        body.style.whiteSpace = 'pre-wrap';
        item.classList.remove('is-collapsed');
        item.querySelector('.msg-collapse-bar span').textContent = '▶ 展開完整內容';
        button.remove();
      } catch {
        if (!signal.aborted) {
          button.disabled = false;
          button.textContent = 'Retry loading full message';
        }
      }
    });

    window.toggleMessageCollapse = function(itemEl) {
      if (!itemEl || itemEl.dataset.collapsible !== 'true') return;
      itemEl.classList.toggle('is-collapsed');
    };

    window.onMessageBodyClick = function(bodyEl) {
      const itemEl = bodyEl.closest('.message-item');
      if (itemEl && itemEl.classList.contains('is-collapsed')) {
        itemEl.classList.remove('is-collapsed');
      }
    };

    function escapeHtml(str) {
      return (str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    // Fast lightweight markdown parser
    function formatMarkdown(content) {
      if (!content) return '';
      let text = escapeHtml(content);

      // Fenced code blocks
      text = text.replace(new RegExp('\\x60\\x60\\x60([\\\\w-]*)\\n([\\\\s\\\\S]*?)\\x60\\x60\\x60', 'g'), function(match, lang, code) {
        return '<pre><code class="lang-' + lang + '">' + code.trim() + '</code></pre>';
      });

      // Inline code
      text = text.replace(new RegExp('\\x60([^\\x60]+)\\x60', 'g'), '<code>$1</code>');

      // Bold & Italic
      text = text.replace(/\\*\\*([^\\*]+)\\*\\*/g, '<strong>$1</strong>');
      text = text.replace(/\\*([^\\*]+)\\*/g, '<em>$1</em>');

      // Line breaks to paragraphs
      const paragraphs = text.split(/\\n\\n+/).map(function(p) {
        if (p.startsWith('<pre') || p.startsWith('<ul') || p.startsWith('<ol')) return p;
        return '<p>' + p.replace(/\\n/g, '<br/>') + '</p>';
      });

      return paragraphs.join('');
    }

    // Event Listeners
    searchInput.addEventListener('input', (e) => {
      state.query = e.target.value;
      debouncedSearch();
    });

    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      state.query = '';
      searchInput.focus();
      state.page = 1;
      executeSearch();
    });

    function updateAgentButtons() {
      agentFilters.querySelectorAll('.pill').forEach(p => {
        const selected = p.dataset.agent === state.agent;
        p.classList.toggle('active', selected);
        p.setAttribute('aria-pressed', String(selected));
      });
    }
    agentFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('.pill');
      if (!btn) return;
      state.agent = btn.dataset.agent || '';
      updateAgentButtons();
      state.page = 1;
      executeSearch();
    });

    roleFilter.addEventListener('change', (e) => {
      state.role = e.target.value;
      state.page = 1;
      executeSearch();
    });

    machineFilter.addEventListener('change', (e) => {
      state.machine = e.target.value;
      state.page = 1;
      executeSearch();
    });

    workspaceFilter.addEventListener('input', debounce((e) => {
      state.workspace = e.target.value;
      state.page = 1;
      executeSearch();
    }, 250));

    function showRoute() {
      const id = new URLSearchParams(location.hash.slice(1)).get('session');
      document.body.classList.toggle('viewing-session', !!id);
      if (id) {
        loadSession(id);
        if (compactView.matches) backResults.focus();
      } else if (compactView.matches) {
        (resultsContainer.querySelector('.selected') || searchInput).focus();
      } else {
        const first = resultsContainer.querySelector('.result-card');
        if (first) loadSession(first.dataset.sessionId);
      }
    }

    function returnToResults() {
      if (history.state?.fromResults) history.back();
      else {
        history.replaceState(null, '', location.pathname + location.search);
        showRoute();
      }
    }
    backResults.addEventListener('click', returnToResults);
    window.addEventListener('hashchange', showRoute);

    resultsContainer.addEventListener('click', (e) => {
      const card = e.target.closest('.result-card');
      if (card && card.dataset.sessionId) {
        const hash = '#' + new URLSearchParams({ session: card.dataset.sessionId });
        if (location.hash !== hash) {
          if (document.body.classList.contains('viewing-session')) {
            history.replaceState(history.state, '', hash);
          } else {
            history.pushState({ fromResults: true }, '', hash);
          }
        }
        showRoute();
      }
    });

    pagePrev.addEventListener('click', () => {
      if (state.page > 1) {
        state.page--;
        executeSearch();
      }
    });

    pageNext.addEventListener('click', () => {
      if (state.page < state.totalPages) {
        state.page++;
        executeSearch();
      }
    });

    btnToggleCollapse.addEventListener('click', () => {
      state.collapseAll = !state.collapseAll;
      btnToggleCollapse.classList.toggle('active', state.collapseAll);
      const span = btnToggleCollapse.querySelector('span');
      if (span) span.textContent = state.collapseAll ? '📖 展開全部' : '🗜️ 收合全部';

      const collapsibleItems = messagesContainer.querySelectorAll('.message-item[data-collapsible="true"]');
      collapsibleItems.forEach((item) => {
        item.classList.toggle('is-collapsed', state.collapseAll);
      });
    });

    btnToggleTools.addEventListener('click', () => {
      state.hideTools = !state.hideTools;
      btnToggleTools.classList.toggle('active', state.hideTools);
      const span = btnToggleTools.querySelector('span');
      if (span) span.textContent = state.hideTools ? '⚙️ Tools Hidden' : '⚙️ Tools';
      if (state.currentSessionData) {
        loadSession(state.activeSessionId);
      }
    });

    btnCopyId.addEventListener('click', () => {
      if (state.activeSessionId) {
        navigator.clipboard.writeText(state.activeSessionId);
        btnCopyId.innerHTML = '<span>✓ Copied!</span>';
        setTimeout(() => { btnCopyId.innerHTML = '<span>📋 Copy ID</span>'; }, 1500);
      }
    });

    btnExportMd.addEventListener('click', () => {
      if (!state.currentSessionData) return;
      const s = state.currentSessionData.session;
      const a = document.createElement('a');
      a.href = '/api/sessions/' + encodeURIComponent(s.id) + '?format=markdown';
      a.download = s.id + '.md';
      a.click();
    });

    // Theme toggle
    themeToggle.addEventListener('click', () => {
      document.documentElement.classList.toggle('dark');
      const isDark = document.documentElement.classList.contains('dark');
      localStorage.setItem('agent-vault-theme', isDark ? 'dark' : 'light');
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      const editing = e.target.matches?.('input, textarea, select, [contenteditable="true"]');
      const inMobileSession = compactView.matches && document.body.classList.contains('viewing-session');
      if (!inMobileSession && ((!editing && e.key === '/') || ((e.ctrlKey || e.metaKey) && e.key === 'k'))) {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
      } else if (e.key === 'Escape') {
        if (inMobileSession) returnToResults();
        else if (document.activeElement === searchInput) {
          searchInput.blur();
        }
      }
    });

    // Init Theme
    const savedTheme = localStorage.getItem('agent-vault-theme');
    if (savedTheme === 'light') {
      document.documentElement.classList.remove('dark');
    }

    // Initial Load
    updateAgentButtons();
    if (location.hash) showRoute();
    else if (!compactView.matches) searchInput.focus();
    loadStats();
    executeSearch();
  </script>
</body>
</html>`;
}
