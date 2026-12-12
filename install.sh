#!/bin/sh
set -eu

AGENT_VAULT_REPO="${AGENT_VAULT_REPO:-zzlee/agent-vault}"
AGENT_VAULT_REF="${AGENT_VAULT_REF:-main}"
AGENT_VAULT_VERSION="${AGENT_VAULT_VERSION:-}"
AGENT_VAULT_ARCHIVE="${AGENT_VAULT_ARCHIVE:-}"
AGENT_VAULT_LOCAL_DIR="${AGENT_VAULT_LOCAL_DIR:-}"

AGENT_VAULT_HOME="${AGENT_VAULT_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/agent-vault}"
AGENT_VAULT_BIN_DIR="${AGENT_VAULT_BIN_DIR:-$HOME/.local/bin}"
AGENT_VAULT_HOST="${AGENT_VAULT_HOST:-127.0.0.1}"
AGENT_VAULT_PORT="${AGENT_VAULT_PORT:-3000}"
AGENT_VAULT_NO_SERVICE="${AGENT_VAULT_NO_SERVICE:-0}"

log() {
  printf '[agent-vault] %s\n' "$*"
}

fail() {
  printf '[agent-vault] Error: %s\n' "$*" >&2
  exit 1
}

sh_quote() {
  printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"
}

if ! command -v tar >/dev/null 2>&1; then
  fail "tar is required to install agent-vault."
fi

download_file() {
  url="$1"
  dest="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$url" -o "$dest"
    return $?
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$dest" "$url"
    return $?
  else
    fail "curl or wget is required to download agent-vault."
  fi
}

node_major_ok() {
  bin="$1"
  [ -n "$bin" ] && [ -x "$bin" ] || return 1
  "$bin" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' >/dev/null 2>&1
}

NODE_BIN="${AGENT_VAULT_NODE_BIN:-}"
if ! node_major_ok "$NODE_BIN"; then
  sys_node="$(command -v node 2>/dev/null || true)"
  if node_major_ok "$sys_node"; then
    NODE_BIN="$sys_node"
  else
    fail "Node.js (>= 20) is required. Please install Node.js 20+ and re-run this installer."
  fi
fi

if ! command -v npm >/dev/null 2>&1; then
  fail "npm is required to install agent-vault dependencies."
fi

WORK_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT INT TERM

EXTRACT_DIR="$WORK_DIR/extract"
mkdir -p "$EXTRACT_DIR"
SRC_DIR=""

if [ -n "$AGENT_VAULT_ARCHIVE" ]; then
  [ -f "$AGENT_VAULT_ARCHIVE" ] || fail "Archive not found: $AGENT_VAULT_ARCHIVE"
  log "Extracting local archive $AGENT_VAULT_ARCHIVE..."
  tar -xzf "$AGENT_VAULT_ARCHIVE" -C "$EXTRACT_DIR"
elif [ -n "$AGENT_VAULT_LOCAL_DIR" ]; then
  [ -f "$AGENT_VAULT_LOCAL_DIR/package.json" ] || fail "Invalid local source dir: $AGENT_VAULT_LOCAL_DIR"
  log "Staging from local directory $AGENT_VAULT_LOCAL_DIR..."
  SRC_DIR="$EXTRACT_DIR/agent-vault"
  mkdir -p "$SRC_DIR"
  cp "$AGENT_VAULT_LOCAL_DIR/package.json" "$SRC_DIR/"
  [ -f "$AGENT_VAULT_LOCAL_DIR/package-lock.json" ] && cp "$AGENT_VAULT_LOCAL_DIR/package-lock.json" "$SRC_DIR/"
  [ -f "$AGENT_VAULT_LOCAL_DIR/tsconfig.json" ] && cp "$AGENT_VAULT_LOCAL_DIR/tsconfig.json" "$SRC_DIR/"
  [ -f "$AGENT_VAULT_LOCAL_DIR/README.md" ] && cp "$AGENT_VAULT_LOCAL_DIR/README.md" "$SRC_DIR/"
  cp -R "$AGENT_VAULT_LOCAL_DIR/bin" "$SRC_DIR/"
  [ -d "$AGENT_VAULT_LOCAL_DIR/dist" ] && cp -R "$AGENT_VAULT_LOCAL_DIR/dist" "$SRC_DIR/"
  [ -d "$AGENT_VAULT_LOCAL_DIR/src" ] && cp -R "$AGENT_VAULT_LOCAL_DIR/src" "$SRC_DIR/"
  [ -d "$AGENT_VAULT_LOCAL_DIR/scripts" ] && cp -R "$AGENT_VAULT_LOCAL_DIR/scripts" "$SRC_DIR/"
  [ -d "$AGENT_VAULT_LOCAL_DIR/node_modules" ] && cp -R "$AGENT_VAULT_LOCAL_DIR/node_modules" "$SRC_DIR/"
else
  archive_file="$WORK_DIR/agent-vault.tar.gz"
  downloaded=0

  if [ -n "$AGENT_VAULT_VERSION" ]; then
    if [ "$AGENT_VAULT_VERSION" = "latest" ]; then
      tag_url=""
      api_url="https://api.github.com/repos/${AGENT_VAULT_REPO}/releases/latest"
      log "Resolving latest release for ${AGENT_VAULT_REPO}..."
      api_json="$WORK_DIR/release.json"
      if download_file "$api_url" "$api_json" 2>/dev/null; then
        asset_url="$("$NODE_BIN" -e '
          const fs = require("fs");
          const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
          const asset = (data.assets || []).find((a) => /^agent-vault-.*\.tgz$/.test(a.name));
          if (asset && asset.browser_download_url) process.stdout.write(asset.browser_download_url);
        ' "$api_json" 2>/dev/null || true)"
        if [ -n "$asset_url" ]; then
          log "Downloading release artifact $asset_url..."
          if download_file "$asset_url" "$archive_file"; then
            downloaded=1
          fi
        fi
        if [ "$downloaded" -eq 0 ]; then
          tag_url="$("$NODE_BIN" -e '
            const fs = require("fs");
            const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
            if (data.tarball_url) process.stdout.write(data.tarball_url);
          ' "$api_json" 2>/dev/null || true)"
        fi
      fi
      if [ "$downloaded" -eq 0 ] && [ -n "$tag_url" ]; then
        log "Downloading latest release source tarball..."
        if download_file "$tag_url" "$archive_file"; then
          downloaded=1
        fi
      fi
    else
      ver_num="${AGENT_VAULT_VERSION#v}"
      asset_url="https://github.com/${AGENT_VAULT_REPO}/releases/download/${AGENT_VAULT_VERSION}/agent-vault-${ver_num}.tgz"
      log "Downloading release ${AGENT_VAULT_VERSION}..."
      if download_file "$asset_url" "$archive_file" 2>/dev/null; then
        downloaded=1
      else
        tag_url="https://github.com/${AGENT_VAULT_REPO}/archive/refs/tags/${AGENT_VAULT_VERSION}.tar.gz"
        log "Release artifact not found; downloading source tag ${AGENT_VAULT_VERSION}..."
        if download_file "$tag_url" "$archive_file"; then
          downloaded=1
        fi
      fi
    fi
  else
    branch_url="https://github.com/${AGENT_VAULT_REPO}/archive/refs/heads/${AGENT_VAULT_REF}.tar.gz"
    tag_url="https://github.com/${AGENT_VAULT_REPO}/archive/refs/tags/${AGENT_VAULT_REF}.tar.gz"
    log "Downloading agent-vault source (${AGENT_VAULT_REPO}@${AGENT_VAULT_REF})..."
    if download_file "$branch_url" "$archive_file" 2>/dev/null || download_file "$tag_url" "$archive_file"; then
      downloaded=1
    fi
  fi

  [ "$downloaded" -eq 1 ] || fail "Failed to download agent-vault from GitHub (${AGENT_VAULT_REPO})."
  tar -xzf "$archive_file" -C "$EXTRACT_DIR"
fi

if [ -z "$SRC_DIR" ]; then
  if [ -f "$EXTRACT_DIR/package.json" ]; then
    SRC_DIR="$EXTRACT_DIR"
  else
    for candidate in "$EXTRACT_DIR"/*; do
      if [ -f "$candidate/package.json" ]; then
        SRC_DIR="$candidate"
        break
      fi
    done
  fi
fi

[ -n "$SRC_DIR" ] && [ -f "$SRC_DIR/package.json" ] || fail "Extracted archive does not contain package.json."

# Install dependencies and build if dist/ is missing
if [ -d "$SRC_DIR/node_modules" ] && [ -f "$SRC_DIR/dist/index.js" ]; then
  log "Verified bundled build and dependencies with $NODE_BIN."
elif [ -f "$SRC_DIR/dist/index.js" ]; then
  log "Installing production dependencies..."
  if [ -f "$SRC_DIR/package-lock.json" ]; then
    (cd "$SRC_DIR" && npm ci --omit=dev)
  else
    (cd "$SRC_DIR" && npm install --omit=dev)
  fi
else
  log "Installing dependencies..."
  if [ -f "$SRC_DIR/package-lock.json" ]; then
    (cd "$SRC_DIR" && npm ci)
  else
    (cd "$SRC_DIR" && npm install)
  fi
  log "Building TypeScript project..."
  (cd "$SRC_DIR" && npm run build)
fi

# Verify better-sqlite3 native binding is present
if [ ! -f "$SRC_DIR/node_modules/better-sqlite3/build/Release/better_sqlite3.node" ] && \
   ! find "$SRC_DIR/node_modules/better-sqlite3/prebuilds" -name '*.node' 2>/dev/null | grep -q .; then
  log "Rebuilding native binding for better-sqlite3..."
  (cd "$SRC_DIR" && npm rebuild better-sqlite3)
fi

mkdir -p "$AGENT_VAULT_HOME" "$AGENT_VAULT_BIN_DIR"

APP_DIR="$AGENT_VAULT_HOME/app"
APP_TMP="$AGENT_VAULT_HOME/app.new.$$"
rm -rf "$APP_TMP"
mkdir -p "$APP_TMP"

cp "$SRC_DIR/package.json" "$APP_TMP/"
[ -f "$SRC_DIR/package-lock.json" ] && cp "$SRC_DIR/package-lock.json" "$APP_TMP/"
[ -f "$SRC_DIR/README.md" ] && cp "$SRC_DIR/README.md" "$APP_TMP/"
cp -R "$SRC_DIR/bin" "$SRC_DIR/dist" "$SRC_DIR/node_modules" "$APP_TMP/"
[ -d "$SRC_DIR/scripts" ] && cp -R "$SRC_DIR/scripts" "$APP_TMP/"
chmod +x "$APP_TMP/bin/agent-vault.js"

rm -rf "$APP_DIR"
mv "$APP_TMP" "$APP_DIR"

BIN_PATH="$AGENT_VAULT_BIN_DIR/agent-vault"
cat > "$BIN_PATH" <<EOF
#!/bin/sh
exec $(sh_quote "$NODE_BIN") $(sh_quote "$APP_DIR/bin/agent-vault.js") "\$@"
EOF
chmod +x "$BIN_PATH"

INSTALLED_VERSION="$("$BIN_PATH" --version 2>/dev/null || echo unknown)"
log "Installed agent-vault v${INSTALLED_VERSION}"
log "  App dir: $APP_DIR"
log "  Binary:  $BIN_PATH"

SERVICE_REGISTERED=0
if [ "$AGENT_VAULT_NO_SERVICE" != "1" ]; then
  if [ "$(uname -s)" = "Linux" ] && \
     command -v systemctl >/dev/null 2>&1 && \
     systemctl --user show-environment >/dev/null 2>&1; then
    UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
    UNIT_FILE="$UNIT_DIR/agent-vault.service"
    mkdir -p "$UNIT_DIR"
    cat > "$UNIT_FILE" <<EOF
[Unit]
Description=agent-vault MCP & Web UI Server
After=network.target

[Service]
Type=simple
ExecStart=${BIN_PATH} serve --host ${AGENT_VAULT_HOST} --port ${AGENT_VAULT_PORT}
Restart=on-failure
RestartSec=2

[Install]
WantedBy=default.target
EOF
    systemctl --user daemon-reload
    systemctl --user enable agent-vault.service >/dev/null 2>&1 || true
    systemctl --user restart agent-vault.service
    SERVICE_REGISTERED=1
    log "  Service: agent-vault.service (enabled & started)"
    log "  URL:     http://${AGENT_VAULT_HOST}:${AGENT_VAULT_PORT}"
  else
    log "  Service: skipped (systemd --user not available)"
  fi
fi

case ":${PATH}:" in
  *":${AGENT_VAULT_BIN_DIR}:"*) ;;
  *)
    log ""
    log "Note: ${AGENT_VAULT_BIN_DIR} is not currently in your PATH."
    log "Add it to your shell profile (e.g. ~/.bashrc or ~/.zshrc):"
    log "  export PATH=\"${AGENT_VAULT_BIN_DIR}:\$PATH\""
    ;;
esac

log ""
log "Next steps:"
log "  agent-vault init               # Create ~/agent-vault-data and configure it"
log "  agent-vault repo <path>        # Or point to an existing vault data repo"
if [ "$SERVICE_REGISTERED" -eq 1 ]; then
  log "  systemctl --user restart agent-vault  # Restart after changing data repo"
  log "  journalctl --user -u agent-vault -f   # View service logs"
fi
log "  agent-vault doctor             # Verify detected local AI agents"
log "  agent-vault update             # Upgrade agent-vault in the future"
