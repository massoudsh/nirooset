# نیروست UI (Vite + React)
#
# Targets:
#   dev  -> vite dev server with hot reload
#   prod -> static build served by nginx (default)
#
# Both listen on port 80 so the compose port mapping never changes when
# switching between them (node runs as root in the container).
#
# Contract addresses are injected at container start by docker/ui-entrypoint.sh,
# so one image works for Anvil, Sepolia, or any other deployment without a
# rebuild.
#
# Base images are overridable so a registry mirror can be used when
# registry-1.docker.io is unreachable:
#   NODE_IMAGE   (default node:20-alpine)
#   NGINX_IMAGE  (default nginx:1.27-alpine)

ARG NODE_IMAGE=node:20-alpine
ARG NGINX_IMAGE=nginx:1.27-alpine

FROM ${NODE_IMAGE} AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund --include=dev

# ---------------------------------------------------------------------------
# Development (hot reload)
# ---------------------------------------------------------------------------
FROM base AS dev
ENV NODE_ENV=development \
    VITE_OPEN=false
COPY . .
RUN chmod +x docker/ui-entrypoint.sh
EXPOSE 80
ENTRYPOINT ["/bin/sh", "/app/docker/ui-entrypoint.sh"]
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "80"]

# ---------------------------------------------------------------------------
# Production build
# ---------------------------------------------------------------------------
FROM base AS build
ENV NODE_ENV=production
COPY . .
RUN npm run build

# ---------------------------------------------------------------------------
# Production runtime (nginx)
# ---------------------------------------------------------------------------
FROM ${NGINX_IMAGE} AS prod
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY docker/ui-entrypoint.sh /usr/local/bin/ui-entrypoint.sh
RUN chmod +x /usr/local/bin/ui-entrypoint.sh
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1/config.js || exit 1
ENTRYPOINT ["/usr/local/bin/ui-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
