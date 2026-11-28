#!/usr/bin/env bash
set -euo pipefail

# Load .env if present
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

PORT="${PORT:-3000}"

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "Error: 'cloudflared' is not installed."
  echo "Install it from https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
  exit 1
fi

if [ ! -d dist/client ] || [ ! -d dist/server ]; then
  echo "Building Personal Feed..."
  npm run build
fi

echo "Starting Personal Feed on http://localhost:${PORT}..."
NODE_ENV=production node dist/server/server/index.js &
SERVER_PID=$!

cleanup() {
  echo ""
  echo "Stopping Personal Feed..."
  kill "$SERVER_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

sleep 1

if [ -n "${CLOUDFLARED_TUNNEL_TOKEN:-}" ]; then
  echo "Starting named Cloudflare Tunnel..."
  cloudflared tunnel run --token "$CLOUDFLARED_TUNNEL_TOKEN"
else
  echo "Starting quick Cloudflare Tunnel for http://localhost:${PORT}..."
  echo "Open the https://*.trycloudflare.com URL printed below on your phone!"
  cloudflared tunnel --url "http://localhost:${PORT}"
fi
