#!/usr/bin/env bash
# Data migration from the original SiteLedger D1 database into Site Loop's D1.
# Industry-standard logical export -> import. The source database is only read,
# never written. Intended for a FRESH target database (one-time); re-running
# against an already-populated target will duplicate rows.
#
# Prerequisites:
#   - CLOUDFLARE_API_TOKEN exported (D1 Edit on both databases)
#   - Run `npx wrangler d1 migrations apply siteloop --remote` first (schema).
#   - The export step must run where wrangler can resolve the SOURCE database
#     (a checkout of the original project with its wrangler config), so run
#     the export from there if this is a different machine.
#
# Usage: bash scripts/migrate-from-siteledger.sh [source_db_name] [target_db_name]
set -euo pipefail

SOURCE_DB_NAME="${1:-siteledger}"
TARGET_DB_NAME="${2:-siteloop}"
DUMP="$(mktemp /tmp/siteloop-migration-XXXXXX.sql)"

echo "==> Exporting business data from D1 '$SOURCE_DB_NAME' (read-only)..."
npx wrangler d1 export "$SOURCE_DB_NAME" --remote --no-schema --output "$DUMP" \
  --table organizations --table users --table memberships --table branding \
  --table clients --table technicians --table jobs --table job_assignments \
  --table documents --table sequences

echo "==> Importing into D1 '$TARGET_DB_NAME'..."
npx wrangler d1 execute "$TARGET_DB_NAME" --remote --file "$DUMP"

echo "==> Row counts in '$TARGET_DB_NAME':"
npx wrangler d1 execute "$TARGET_DB_NAME" --remote --json --command \
  "SELECT (SELECT count(*) FROM organizations) orgs,(SELECT count(*) FROM users) users,(SELECT count(*) FROM clients) clients,(SELECT count(*) FROM technicians) techs,(SELECT count(*) FROM jobs) jobs,(SELECT count(*) FROM documents) docs"

rm -f "$DUMP"
echo "==> Migration complete."
