# Docker — run the whole نیروست stack

Every part of the project runs in containers: the Solidity contracts (Foundry),
the local chain (Anvil), the TypeScript SDK, and the React UI (nginx).

```
docker compose up -d --build      # chain + contracts deployed + UI
open http://localhost:3000
```

That is the whole recipe. Nothing has to be installed on the host except Docker
(Engine 24+ or Docker Desktop) with Compose v2.

> **No ghcr.io image is needed.** Foundry is installed from its GitHub release
> tarball during the build, because the container image streams its layers from
> GitHub's container CDN, which fails with `EOF` / `unexpected EOF` on some
> networks even when GitHub itself works. If a base image will not pull, point
> `ALPINE_IMAGE` / `NODE_IMAGE` / `NGINX_IMAGE` at a mirror (see
> [Base images and mirrors](#base-images-and-mirrors)).
>
> To skip the chain entirely and just use the app in demo mode:
>
> ```bash
> docker compose up -d --no-deps --build ui    # http://localhost:3000
> ```

---

## Services

| Service | Image / build | Purpose | URL / port |
|---|---|---|---|
| `anvil` | `Dockerfile.contracts` (`foundry` target) | Local EVM chain (chain id `31337`) | `http://localhost:8545` |
| `deploy` | `Dockerfile.contracts` (runtime target) | One-shot: deploys all 8 contracts and writes the address manifest | – |
| `ui` | `ui/Dockerfile` (prod or dev target) | React dashboard | `http://localhost:3000` |
| `sdk` | `sdk/Dockerfile` | Profile `tools`: tests + builds `sdk/dist` | – |
| `contracts` | `Dockerfile.contracts` | Profile `tools`: `forge test` and any forge/cast command | – |

The startup order is enforced: `deploy` waits for `anvil` to be healthy, and `ui`
waits for `deploy` to finish successfully. Contract addresses are passed to the
UI through the `deployments` volume and rendered into `/config.js` when the UI
container starts, so a deployment never requires a UI rebuild.

---

## Everyday commands

```bash
# Build and start everything (chain, deployment, UI)
docker compose up -d --build

# Follow logs
docker compose logs -f              # everything
docker compose logs -f deploy       # just the deployment
docker compose logs -f ui

# What did the deploy job write?
docker compose exec ui cat /deployments/ui.env

# Stop the stack (chain state is in memory, so it is discarded)
docker compose down

# Stop and also drop the deployment manifest volume
docker compose down -v
```

### Hot reload while developing the UI

```bash
UI_TARGET=dev docker compose up -d --build ui
```

The Vite dev server listens on the same `http://localhost:3000`; `ui/src`,
`index.html`, `tailwind.config.js` and `postcss.config.js` are mounted from the
host.

### SDK tests and build

```bash
docker compose --profile tools run --rm sdk
# artifacts appear in ./sdk/dist
```

### Contract tests and forge/cast commands

```bash
docker compose --profile tools run --rm contracts test -vv
docker compose --profile tools run --rm contracts build --sizes

# cast runs inside the chain container, so the RPC is local to it
docker compose exec anvil cast block-number --rpc-url http://127.0.0.1:8545
docker compose exec anvil cast balance \
  0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 --rpc-url http://127.0.0.1:8545
```

### Re-deploy contracts

`deploy` reuses a deployment that is still live on the chain. To force a fresh set:

```bash
FORCE_DEPLOY=1 docker compose up -d --force-recreate deploy
```

---

## Connecting a wallet

The UI talks to the chain through a browser wallet, so add the local network once:

| Field | Value |
|---|---|
| Network name | Anvil Local |
| RPC URL | `http://localhost:8545` |
| Chain ID | `31337` |
| Currency symbol | `ETH` |
| Block explorer | *(leave empty)* |

Import an Anvil test account to get funds, e.g. account #0
`0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80`
(this key is public and only valid for local chains — never use it anywhere real).

After connecting on chain id `31337` the UI resolves the addresses that `deploy`
published, and the dashboard, energy market, registry, settlement, staking and
governance views operate against the local contracts.

---

## Deploying to a testnet from the same image

The `deploy` service works against any RPC, not just the local chain:

```bash
RPC_URL=https://ethereum-sepolia-rpc.publicnode.com \
PRIVATE_KEY=0xYOUR_TESTNET_KEY \
FORCE_DEPLOY=1 \
docker compose run --rm --no-deps deploy
```

Then read the addresses and hand them to the UI:

```bash
docker compose run --rm --no-deps --entrypoint cat deploy /deployments/ui.env
```

To pin those addresses in a long-running UI container, pass them as environment
variables (they win over the manifest file):

```bash
VITE_ENERGY_TOKEN_ADDRESS=0x... VITE_ENERGY_MARKET_ADDRESS=0x... \
docker compose up -d ui
```

Note: `VITE_*` values in `ui/.env` are still honoured as build-time defaults when
you build the image outside compose, but the container environment always wins.

---

## Configuration

Everything is optional; the defaults give a working local stack.

| Variable | Default | Used by | Meaning |
|---|---|---|---|
| `UI_PORT` | `3000` | compose | Host port for the UI |
| `ANVIL_PORT` | `8545` | compose | Host port for the chain |
| `CHAIN_ID` | `31337` | compose | Anvil chain id |
| `UI_TARGET` | `prod` | compose | `prod` (nginx) or `dev` (Vite HMR) |
| `FORCE_DEPLOY` | `0` | deploy | `1` redeploys even if contracts are live |
| `PRIVATE_KEY` | Anvil account #0 | deploy | Deployer key |
| `RPC_URL` | `http://anvil:8545` | deploy | Chain to deploy to |
| `DEPLOY_TIMEOUT` | `120` | deploy | Seconds to wait for the RPC |
| `FOUNDRY_RELEASE` | `stable` | anvil, contracts | Foundry release tag from GitHub (`stable`, `nightly`, `v1.5.1`) |
| `ALPINE_IMAGE` | `alpine:3.20` | anvil, contracts | Base image for the chain and contracts builds |
| `NODE_IMAGE` | `node:20-alpine` | ui, sdk | Node base image |
| `NGINX_IMAGE` | `nginx:1.27-alpine` | ui | nginx base image |
| `VITE_*_ADDRESS` | – | ui | Explicit contract address override |

Put overrides in a `.env` file next to `docker-compose.yml` (git-ignored) or pass
them on the command line.

---

## How the images are built

- **`Dockerfile.contracts`** — installs Foundry from its GitHub release tarball
  into Alpine, fetches the `forge-std` revision pinned in `foundry.lock` (the
  submodule is not committed), then compiles and runs `forge test` as part of the
  image build, so a broken contract set cannot ship. The `foundry` stage is also
  what the `anvil` service builds from. The runtime stage keeps `out/`, `lib/`
  and the solc cache, so `forge`/`cast` commands need no network access.
- **`ui/Dockerfile`** — `npm ci`, `vite build`, then nginx. `docker/nginx.conf`
  adds SPA fallback, immutable asset caching, and no-store on `config.js`.
- **`sdk/Dockerfile`** — `npm install` (the SDK has no lockfile), `npm test`,
  `npm run build`.

### Runtime UI configuration

`ui/docker/ui-entrypoint.sh` runs before the server starts and writes
`/config.js`:

```js
window.__NIROOSET_CONFIG__ = {
  "VITE_ENERGY_TOKEN_ADDRESS": "0x...",
  ...
};
```

`ui/src/config/runtimeEnv.js` reads that object first and falls back to the
build-time values inlined by `vite.config.js`. Only keys starting with `VITE_`
and values made of `[A-Za-z0-9._:-]` are written, so a malformed manifest cannot
inject code.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `ui` stays in "created" state | `deploy` did not finish successfully; check `docker compose logs deploy` |
| UI shows no contracts | Wallet is on a different chain id; switch to `31337` (Anvil Local) |
| `address already in use` | Another process uses 3000/8545; set `UI_PORT` / `ANVIL_PORT` |
| Deploy fails with `insufficient funds` | Non-local RPC used without a funded key; fund the deployer |
| Contracts look stale after a restart | Chain state is in memory; `docker compose down` then `up -d` gives a fresh chain |
| Slow first build | The Foundry release (~77 MB) and solc download once, then stay in the Docker cache |
| `TLS handshake timeout` / `EOF` while pulling a base image | The registry is unreachable from your network. Point `ALPINE_IMAGE` / `NODE_IMAGE` / `NGINX_IMAGE` at a mirror (see [Base images and mirrors](#base-images-and-mirrors)) |
| `curl: (22) ... 404` downloading Foundry | `FOUNDRY_RELEASE` names a tag that has no Linux asset; use `stable`, `nightly`, or a real tag like `v1.5.1` |

## Base images and mirrors

Only three public base images are used, and each can be redirected:

| Setting | Default | Used by |
|---|---|---|
| `ALPINE_IMAGE` | `alpine:3.20` | `anvil`, `deploy`, `contracts` |
| `NODE_IMAGE` | `node:20-alpine` | `ui`, `sdk` |
| `NGINX_IMAGE` | `nginx:1.27-alpine` | `ui` (prod target) |

Foundry itself is **not** a container image: the build downloads
`foundry_<release>_linux_<arch>.tar.gz` from GitHub releases and installs
`forge`, `cast`, `anvil` and `chisel` into the Alpine image. Likewise
`forge-std` is fetched from `codeload.github.com` at the revision pinned in
`foundry.lock`. Both come from the same host `git` already uses, so if you can
clone this repository you can build these images.

If `registry-1.docker.io` is unreachable, put a mirror you trust in `.env`:

```bash
ALPINE_IMAGE=docker.arvancloud.ir/library/alpine:3.20
NODE_IMAGE=docker.arvancloud.ir/library/node:20-alpine
NGINX_IMAGE=docker.arvancloud.ir/library/nginx:1.27-alpine
```

`docker.arvancloud.ir` and `docker.iranserver.com` were both confirmed to serve
`library/alpine:3.20`. **A mirror is a third party**: it serves the bytes your
build depends on, so prefer one you trust or a proxy you run yourself.

To pin the toolchain rather than track a moving tag:

```bash
FOUNDRY_RELEASE=v1.5.1
```

## Checking a source before a long build

Each of these should answer with `200` (or `302` for the release redirect)
within seconds. If one hangs, that source is the problem — not the project.

```bash
curl -sI -m 10 -o /dev/null -w '%{http_code}\n' \
  https://github.com/foundry-rs/foundry/releases/download/stable/foundry_stable_linux_amd64.tar.gz
curl -sI -m 10 -o /dev/null -w '%{http_code}\n' \
  https://codeload.github.com/foundry-rs/forge-std/tar.gz/1801b0541f4fda118a10798fd3486bb7051c5dd6
curl -s  -m 10 -o /dev/null -w '%{http_code}\n' https://registry-1.docker.io/v2/
```

### Fallback: Foundry on the host, UI in Docker

If no mirror works, keep only the UI containerised. The browser talks to the
chain through the wallet, so the UI container never needs to reach it:

```bash
# on the host, with Foundry installed
anvil &
forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast

# UI only — --no-deps skips the compose anvil and deploy services
VITE_ENERGY_TOKEN_ADDRESS=0x... \
VITE_ENERGY_MARKET_ADDRESS=0x... \
VITE_PANEL_NFT_ADDRESS=0x... \
VITE_PANEL_REGISTRY_ADDRESS=0x... \
VITE_STAKING_VAULT_ADDRESS=0x... \
VITE_ENERGY_ORACLE_ADDRESS=0x... \
VITE_SETTLEMENT_ENGINE_ADDRESS=0x... \
VITE_GOVERNANCE_DAO_ADDRESS=0x... \
docker compose up -d --no-deps --build ui
```
