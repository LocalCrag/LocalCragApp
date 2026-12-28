FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS builder
WORKDIR /app
COPY package.json package-lock.json ./
# No lifecycle scripts: the build needs none of them. The package's own postinstall would
# download a Playwright browser, and esbuild, lmdb, @parcel/watcher and msgpackr-extract
# get their binaries from prebuilt optional packages instead of an install script.
RUN npm ci --ignore-scripts
COPY . .
# Next images pass a build id (commit hash and time). Release builds omit it.
# Read the ARG by its environment name. A `$` in that name is expanded by the
# Dockerfile parser, so `process.env.$APP_VERSION` was always undefined and the
# footer fell back to the package.json version.
ARG APP_VERSION=
RUN node -e 'const fs=require("fs"); const v=process.env.APP_VERSION; if (v) fs.writeFileSync("src/environments/build-info.ts", "export const buildVersion: string | null = " + JSON.stringify(v) + ";\n");'
RUN npm run build
# Source maps are for the Sentry upload (sentry-release.yml builds its own copy).
# The image must not serve them to browsers.
RUN find dist/client/browser -name '*.map' -delete

FROM nginx:1.31.11-alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8
COPY --from=builder /app/dist/client/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/nginx.conf.template
COPY nginx-security-headers.conf /etc/nginx/security-headers.conf

ENV SERVER_HOST=server
ENV SERVER_PORT=5000

EXPOSE 4200

# Run as the image's unprivileged nginx user (numeric, so Kubernetes runAsNonRoot can
# verify it). Port 4200 needs no privileges, and nothing is written outside /tmp, so the
# root filesystem can be read-only.
USER 101

# Use envsubst to replace environment variables in nginx config at startup
CMD ["/bin/sh", "-c", "envsubst '${SERVER_HOST} ${SERVER_PORT}' < /etc/nginx/nginx.conf.template > /tmp/nginx.conf && nginx -c /tmp/nginx.conf -g 'daemon off;'"]

LABEL org.opencontainers.image.source=https://github.com/LocalCrag/LocalCragApp
LABEL org.opencontainers.image.description="Client for LocalCrag, a climbing crag database and guidebook platform."
LABEL org.opencontainers.image.licenses="AGPL-3.0"
