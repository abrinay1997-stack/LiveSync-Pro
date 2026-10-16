#!/usr/bin/env bash
# Prepara el entorno al iniciar una sesión de Claude Code (idempotente y rápido si ya está listo).
set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}"
if [ ! -d node_modules ]; then
  npm ci --no-audit --no-fund >/dev/null 2>&1 || echo "[session-start] npm ci (raíz) falló" >&2
fi
if [ -f worker/package-lock.json ] && [ ! -d worker/node_modules ]; then
  (cd worker && npm ci --no-audit --no-fund >/dev/null 2>&1) || echo "[session-start] npm ci (worker) falló" >&2
fi
echo "LiveSync Pro listo. Lee CLAUDE.md (§7 estado actual) antes de empezar."
