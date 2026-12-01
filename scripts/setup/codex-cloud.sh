#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: bash scripts/setup/codex-cloud.sh [--preview PORTAL_HOST]\n' >&2
  exit 2
}

preview_host=
if (( $# != 0 )); then
  [[ $# -eq 2 && $1 == --preview ]] || usage
  preview_host=$2
  [[ $preview_host =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?--3000--preview\.chatgpt\.site$ ]] || usage
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
required_node="$(tr -d '[:space:]' < .nvmrc)"
if [[ "$(node --version)" != "v${required_node#v}" ]]; then
  printf 'TarkovTracker requires Node %s from .nvmrc\n' "$required_node" >&2
  exit 1
fi

export NODE_USE_ENV_PROXY=1
export HUSKY=0
export COREPACK_HOME="${COREPACK_HOME:-/workspace/.tarkovtracker-cloud/corepack}"
store_dir="${PNPM_CONFIG_STORE_DIR:-/workspace/.tarkovtracker-cloud/pnpm-store}"

corepack pnpm install --frozen-lockfile --store-dir "$store_dir"

if [[ -n $preview_host ]]; then
  export API_ALLOWED_HOSTS="$preview_host"
  export __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS="$preview_host"
  export NITRO_PRESET=node-server
  exec corepack pnpm run dev --host 0.0.0.0 --port 3000
fi
