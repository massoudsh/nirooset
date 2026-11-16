#!/bin/sh
# Deploy the full نیروست contract suite to a chain and publish the resulting
# addresses for the UI container.
#
# Environment:
#   RPC_URL         chain to deploy to (default: http://anvil:8545)
#   PRIVATE_KEY     deployer key (default: Anvil account #0)
#   OUTPUT_DIR      where to write local.json + ui.env (default: /deployments)
#   DEPLOY_TIMEOUT  seconds to wait for the RPC to answer (default: 120)
#
# Deployment script logs "NAME=0x..." lines; those become:
#   $OUTPUT_DIR/local.json  — machine readable deployment manifest
#   $OUTPUT_DIR/ui.env      — VITE_*_ADDRESS variables for the UI container
#
# Written for POSIX sh so it runs in the slim Foundry image (no bash/awk needed).
set -eu

RPC_URL="${RPC_URL:-http://anvil:8545}"
OUTPUT_DIR="${OUTPUT_DIR:-/deployments}"
DEPLOY_TIMEOUT="${DEPLOY_TIMEOUT:-120}"
FORCE_DEPLOY="${FORCE_DEPLOY:-0}"
MANIFEST="script/Deploy.s.sol"

# Anvil account #0 — public test key, never use it outside a local chain.
PRIVATE_KEY="${PRIVATE_KEY:-0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80}"
export PRIVATE_KEY

log() { printf '[deploy] %s\n' "$*"; }
die() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }

command -v cast >/dev/null 2>&1 || die "cast not found in image"
command -v forge >/dev/null 2>&1 || die "forge not found in image"

log "waiting for RPC at ${RPC_URL} (timeout ${DEPLOY_TIMEOUT}s)"
waited=0
until cast block-number --rpc-url "${RPC_URL}" >/dev/null 2>&1; do
  waited=$((waited + 2))
  [ "${waited}" -lt "${DEPLOY_TIMEOUT}" ] || die "chain at ${RPC_URL} did not become ready"
  sleep 2
done
log "chain reached at block $(cast block-number --rpc-url "${RPC_URL}")"

# Reuse a deployment that is still live on this chain so repeated `compose up`
# does not pile up duplicate contract sets.
if [ "${FORCE_DEPLOY}" != "1" ] && [ -f "${OUTPUT_DIR}/ui.env" ]; then
  existing="$(sed -n 's/^VITE_ENERGY_TOKEN_ADDRESS=//p' "${OUTPUT_DIR}/ui.env" | head -n 1)"
  if [ -n "${existing}" ]; then
    code="$(cast code "${existing}" --rpc-url "${RPC_URL}" 2>/dev/null || echo 0x)"
    if [ "${code}" != "0x" ] && [ -n "${code}" ]; then
      log "reusing live deployment at ${existing} (set FORCE_DEPLOY=1 to redeploy)"
      sed 's/^/  /' "${OUTPUT_DIR}/ui.env"
      exit 0
    fi
  fi
  log "previous deployment is not live on ${RPC_URL}; deploying again"
fi

log "deploying ${MANIFEST} to ${RPC_URL}"
output="$(forge script "${MANIFEST}" --rpc-url "${RPC_URL}" --broadcast 2>&1)" || {
  printf '%s\n' "${output}" >&2
  die "forge script failed"
}
printf '%s\n' "${output}"

# Keep only "NAME=0x<40 hex>" lines and drop surrounding spaces/tabs
# ([:blank:] keeps the newlines that separate the entries).
pairs="$(printf '%s\n' "${output}" \
  | grep -E '^[[:space:]]*[A-Z_]+=0x[0-9a-fA-F]{40}[[:space:]]*$' \
  | tr -d '[:blank:]')" || true

[ -n "${pairs}" ] || die "no contract addresses found in forge output"

lookup() {
  printf '%s\n' "${pairs}" | sed -n "s/^${1}=//p" | head -n 1
}

mkdir -p "${OUTPUT_DIR}"

ui_env=""
manifest="{"
first=1
for pair in \
  "ENERGY_TOKEN:VITE_ENERGY_TOKEN_ADDRESS" \
  "ENERGY_MARKET:VITE_ENERGY_MARKET_ADDRESS" \
  "PANEL_NFT:VITE_PANEL_NFT_ADDRESS" \
  "PANEL_REGISTRY:VITE_PANEL_REGISTRY_ADDRESS" \
  "STAKING_VAULT:VITE_STAKING_VAULT_ADDRESS" \
  "ENERGY_ORACLE:VITE_ENERGY_ORACLE_ADDRESS" \
  "SETTLEMENT_ENGINE:VITE_SETTLEMENT_ENGINE_ADDRESS" \
  "GOVERNANCE_DAO:VITE_GOVERNANCE_DAO_ADDRESS"
do
  contract="${pair%%:*}"
  env_name="${pair#*:}"
  address="$(lookup "${contract}")"
  [ -n "${address}" ] || die "no address logged for ${contract}; deployment incomplete"

  ui_env="${ui_env}${env_name}=${address}
"
  if [ "${first}" -eq 1 ]; then
    manifest="${manifest}
  \"$(printf '%s' "${contract}" | tr '[:upper:]' '[:lower:]')\": \"${address}\""
    first=0
  else
    manifest="${manifest},
  \"$(printf '%s' "${contract}" | tr '[:upper:]' '[:lower:]')\": \"${address}\""
  fi
done
manifest="${manifest}
}"

printf '%s' "${ui_env}" > "${OUTPUT_DIR}/ui.env"
printf '%s\n' "${manifest}" > "${OUTPUT_DIR}/local.json"
chmod 0644 "${OUTPUT_DIR}/ui.env" "${OUTPUT_DIR}/local.json"

log "manifest written to ${OUTPUT_DIR}/local.json"
sed 's/^/  /' "${OUTPUT_DIR}/ui.env"
log "done"
