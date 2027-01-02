#!/usr/bin/env bash
# Upload a Worker version, send 10% of traffic to it, then promote to 100%.
# Usage: scripts/gradual-deploy.sh [staging]
set -euo pipefail

WRANGLER_ENV="${1:-}"
ENV_ARGS=()
if [[ -n "$WRANGLER_ENV" ]]; then
  ENV_ARGS=(--env "$WRANGLER_ENV")
fi

echo "Uploading Worker version..."
UPLOAD_OUT="$(npx wrangler versions upload "${ENV_ARGS[@]}")"
echo "$UPLOAD_OUT"
NEW_VERSION="$(printf '%s\n' "$UPLOAD_OUT" | sed -n 's/.*Worker Version ID:[[:space:]]*//p' | head -1 | tr -d '[:space:]')"
if [[ -z "$NEW_VERSION" ]]; then
  NEW_VERSION="$(npx wrangler versions list --json "${ENV_ARGS[@]}" | node -e '
    const parsed = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const list = Array.isArray(parsed) ? parsed : (parsed.versions || parsed.items || []);
    const latest = list[0] || {};
    process.stdout.write(latest.id || latest.version_id || latest.versionId || "");
  ')"
fi
if [[ -z "$NEW_VERSION" ]]; then
  echo "Could not read the new version id from wrangler versions upload" >&2
  exit 1
fi

PREV_VERSION="$(npx wrangler deployments status --json "${ENV_ARGS[@]}" | node -e '
  const parsed = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const versions = parsed.versions || parsed.deployment?.versions || [];
  const current = versions.find((item) => Number(item.percentage ?? item.percentage_value) === 100) || versions[0] || {};
  process.stdout.write(current.version_id || current.versionId || current.id || "");
' || true)"

if [[ -n "${PREV_VERSION}" && "$PREV_VERSION" != "$NEW_VERSION" ]]; then
  echo "Routing 10% of traffic to $NEW_VERSION (90% stays on $PREV_VERSION)..."
  npx wrangler versions deploy "${PREV_VERSION}@90%" "${NEW_VERSION}@10%" -y --message "gradual 10%" "${ENV_ARGS[@]}"
  echo "Waiting 60s at 10% before promoting..."
  sleep 60
else
  echo "No previous version found; deploying the new version at 100%."
fi

echo "Routing 100% of traffic to $NEW_VERSION..."
npx wrangler versions deploy "${NEW_VERSION}@100%" -y --message "gradual 100%" "${ENV_ARGS[@]}"
echo "Gradual deploy complete: $NEW_VERSION"
