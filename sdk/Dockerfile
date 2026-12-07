# نیروست SDK (TypeScript client library)
#
# The SDK is a build artifact, not a long-running service: this image type-checks,
# tests, and builds dist/. Used by the compose profile "tools".

ARG NODE_IMAGE=node:20-alpine

FROM ${NODE_IMAGE} AS sdk
WORKDIR /app

COPY package.json ./
# The SDK does not commit a lockfile, so install from package.json.
RUN npm install --no-audit --no-fund

COPY . .

# Build is part of the image so a broken SDK never produces a shippable layer.
RUN npm test && npm run build

CMD ["sh", "-c", "npm test && npm run build"]
