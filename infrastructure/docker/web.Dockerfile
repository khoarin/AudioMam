# Web client image — build context is the repository root.
# Node 22 LTS. Pin pnpm 10.15.x: it reads the lockfileVersion 9.0 lockfile AND treats
# pnpm-workspace.yaml as a settings file (the app's holds only `allowBuilds`, no `packages`).
# Older pnpm (9.x, 10.4) rejects that file with "packages field missing or empty"; corepack's
# moving "latest" pulled pnpm 11 which failed on Node 20. Pinning keeps the build reproducible.
FROM node:22 AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.15.1 --activate
COPY apps/web/package.json apps/web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY apps/web/ ./
RUN pnpm run build

FROM nginx:alpine AS runtime
# Replace the stock server block so nginx serves the SPA (history fallback) and proxies /api to
# the api container. Without this the page loads but every same-origin /api call 404s.
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
