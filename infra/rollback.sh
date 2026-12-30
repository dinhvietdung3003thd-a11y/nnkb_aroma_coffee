#!/usr/bin/env bash
set -euo pipefail
[[ "$1" == staging || "$1" == production ]]
root="/opt/aroma/$1"
old=$(readlink -e "$root/previous")
[[ "$old" == "$root/releases/"* && "${old##*/}" =~ ^[a-f0-9]{40}$ ]]
[[ "${SCHEMA_COMPATIBLE:-}" == confirmed ]]
set -a
source "$root/runtime.env"
set +a
export COMPOSE_PROJECT_NAME="aroma-$1" RELEASE_TAG="${old##*/}"
export COMPOSE_FILE=compose.yml:compose.release.yml
cd "$old"
docker compose up --no-deps --no-build -d --wait backend worker
docker compose up --no-deps --no-build -d --force-recreate --wait nginx
node scripts/smoke.js
ln -sfn "$old" "$root/current"
