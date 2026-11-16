#!/bin/sh
# Generate runtime config for the UI, then start the given command.
#
# Contract addresses are collected from two sources, highest priority last:
#   1. /deployments/ui.env written by the contracts deploy job
#   2. explicit VITE_* environment variables on the container
#
# Only keys starting with VITE_ and values made of [A-Za-z0-9._:-] are written,
# so a malformed deployment file cannot inject code into the served config.js.
set -eu

if [ -z "${CONFIG_DIR:-}" ]; then
  if [ -d /usr/share/nginx/html ]; then
    CONFIG_DIR=/usr/share/nginx/html
  else
    CONFIG_DIR=/app/public
  fi
fi

DEPLOY_ENV_FILE="${DEPLOY_ENV_FILE:-/deployments/ui.env}"

log() { printf '[ui-entrypoint] %s\n' "$*"; }

pairs_file="$(mktemp)"
trap 'rm -f "${pairs_file}"' EXIT

is_safe_value() {
  case "$1" in
    ''|*[!A-Za-z0-9._:-]*) return 1 ;;
    *) return 0 ;;
  esac
}

emit() {
  is_safe_value "$2" || return 0
  printf '%s=%s\n' "$1" "$2" >> "${pairs_file}"
}

# 1. Deployment manifest from the compose deploy job.
if [ -f "${DEPLOY_ENV_FILE}" ]; then
  while IFS= read -r line || [ -n "${line}" ]; do
    case "${line}" in
      ''|'#'*) continue ;;
      VITE_*=*) ;;
      *) continue ;;
    esac
    sed -i "/^${line%%=*}=/d" "${pairs_file}"
    emit "${line%%=*}" "${line#*=}"
  done < "${DEPLOY_ENV_FILE}"
fi

# 2. Explicit container environment overrides the manifest.
for name in \
  VITE_ENERGY_TOKEN_ADDRESS \
  VITE_ENERGY_MARKET_ADDRESS \
  VITE_PANEL_NFT_ADDRESS \
  VITE_PANEL_REGISTRY_ADDRESS \
  VITE_STAKING_VAULT_ADDRESS \
  VITE_ENERGY_ORACLE_ADDRESS \
  VITE_SETTLEMENT_ENGINE_ADDRESS \
  VITE_GOVERNANCE_DAO_ADDRESS \
  VITE_SEPOLIA_ENERGY_TOKEN \
  VITE_SEPOLIA_ENERGY_MARKET \
  VITE_SEPOLIA_PANEL_NFT \
  VITE_SEPOLIA_PANEL_REGISTRY \
  VITE_SEPOLIA_STAKING_VAULT \
  VITE_SEPOLIA_ENERGY_ORACLE \
  VITE_SEPOLIA_SETTLEMENT_ENGINE \
  VITE_SEPOLIA_GOVERNANCE_DAO
do
  eval "current=\${${name}:-}"
  [ -n "${current}" ] || continue
  sed -i "/^${name}=/d" "${pairs_file}"
  emit "${name}" "${current}"
done

mkdir -p "${CONFIG_DIR}"

{
  printf '/* Generated at container start by ui-entrypoint.sh */\n'
  printf 'window.__NIROOSET_CONFIG__ = {'
  first=1
  while IFS= read -r line || [ -n "${line}" ]; do
    [ -n "${line}" ] || continue
    if [ "${first}" -eq 1 ]; then
      first=0
    else
      printf ','
    fi
    printf '\n  "%s": "%s"' "${line%%=*}" "${line#*=}"
  done < "${pairs_file}"
  printf '\n};\n'
} > "${CONFIG_DIR}/config.js"

count="$(wc -l < "${pairs_file}" | tr -d ' ')"
if [ "${count}" -gt 0 ]; then
  log "wrote ${count} runtime config value(s) to ${CONFIG_DIR}/config.js"
else
  log "no runtime config found; serving an empty ${CONFIG_DIR}/config.js"
fi

exec "$@"
