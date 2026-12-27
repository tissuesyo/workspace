# Build context: the repository root.
FROM node:24-alpine AS build
WORKDIR /src
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
COPY . .
RUN --mount=type=cache,target=/root/.cache/node/corepack --mount=type=cache,target=/pnpm-store \
  corepack pnpm install --frozen-lockfile --store-dir /pnpm-store --filter "@workspace/shell..."
RUN --mount=type=cache,target=/root/.cache/node/corepack \
  corepack pnpm --filter "@workspace/shell" run build

FROM nginx:1.30.9-alpine
COPY infra/nginx/base.conf /etc/nginx/nginx.conf
COPY infra/nginx/static.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/apps/workspace-shell/dist /srv
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --retries=6 CMD ["wget", "-q", "--spider", "http://127.0.0.1:8080/healthz"]
CMD ["nginx", "-g", "daemon off;"]
