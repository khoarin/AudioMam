# Web client image — build context is the repository root.
# Node 22 LTS: pnpm 9 (pinned below to match the lockfileVersion 9.0 in pnpm-lock.yaml) needs a
# newer Node than 20. Pinning pnpm keeps the build reproducible instead of tracking corepack's
# moving "latest" (which pulled pnpm 11 and failed on older Node).
FROM node:22 AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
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
