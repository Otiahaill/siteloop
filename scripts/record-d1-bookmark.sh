#!/usr/bin/env bash
# Record a D1 Time Travel bookmark before a migration.
# Usage: scripts/record-d1-bookmark.sh <database-name> [env]
set -euo pipefail

DB_NAME="${1:-}"
WRANGLER_ENV="${2:-}"
if [[ -z "$DB_NAME" ]]; then
  echo "Usage: $0 <database-name> [staging]" >&2
  exit 1
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_DIR="${BOOKMARK_DIR:-./.d1-bookmarks}"
mkdir -p "$OUT_DIR"
OUT_FILE="$OUT_DIR/${DB_NAME}-${STAMP}.json"

ENV_ARGS=()
if [[ -n "$WRANGLER_ENV" ]]; then
  ENV_ARGS=(--env "$WRANGLER_ENV")
fi

echo "Recording Time Travel bookmark for $DB_NAME..."
npx wrangler d1 time-travel info "$DB_NAME" --json "${ENV_ARGS[@]}" | tee "$OUT_FILE"
echo "Saved bookmark to $OUT_FILE"
echo "Restore with: npx wrangler d1 time-travel restore $DB_NAME --bookmark=<bookmark> ${WRANGLER_ENV:+--env $WRANGLER_ENV}"
