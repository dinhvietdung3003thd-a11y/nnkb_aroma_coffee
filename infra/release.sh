#!/usr/bin/env bash
set -euo pipefail
[[ "$TARGET" == staging || "$TARGET" == production ]]
[[ "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ ]]
root="/opt/aroma/$TARGET"
release="$root/releases/$GITHUB_SHA"
mkdir -p "$root/releases"
# A protected runner keeps secrets outside the repository and release tree.
set -a
source "$root/runtime.env"
set +a
export COMPOSE_PROJECT_NAME="aroma-$TARGET" RELEASE_TAG="$GITHUB_SHA"
export COMPOSE_FILE=compose.yml:compose.release.yml
[[ "$APP_BASE_URL" == https://* ]]
if [[ ! -d "$release" ]]; then
  mkdir "$release.tmp"
  git archive "$GITHUB_SHA" | tar -xf - -C "$release.tmp"
  mv -T "$release.tmp" "$release"
fi
cd "$release"
docker compose config -q
docker compose build
for image in "aroma-app:$RELEASE_TAG" "aroma-web:$RELEASE_TAG"; do
  trivy image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 "$image"
done
if [[ -L "$root/current" ]]; then
  mountpoint -q "$BACKUP_DIR"
  # Operators put ingress in maintenance and quiesce writes before approval.
  snapshot=$(node scripts/backup/index.js backup)
  [[ "$snapshot" =~ ^Snapshot\ ([a-f0-9-]{36})$ ]]
  node scripts/backup/index.js verify "$BACKUP_DIR/${BASH_REMATCH[1]}"
  ln -sfn "$(readlink -f "$root/current")" "$root/previous"
elif [[ "$TARGET" == production || -n "$(docker compose ps -aq mysql)" ]]; then
  echo "Bootstrap must be supervised. Refusing to bypass backup."
  exit 1
fi
docker compose up --no-build -d --wait --wait-timeout 300
docker compose restart nginx
for attempt in {1..10}; do
  if node scripts/smoke.js; then
    ln -sfn "$release" "$root/current"
    exit 0
  fi
  sleep 3
done
echo "Keep maintenance mode active. Review docs/runbook.md."
exit 1
