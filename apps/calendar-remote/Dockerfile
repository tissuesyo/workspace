# Build context: the repository root.
FROM node:24-alpine AS build
WORKDIR /src
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
COPY . .
RUN --mount=type=cache,target=/root/.cache/node/corepack --mount=type=cache,target=/pnpm-store \
  corepack pnpm install --frozen-lockfile --store-dir /pnpm-store --filter "@workspace/calendar-remote..."
ARG MODULE_VERSION=1.0.0
RUN --mount=type=cache,target=/root/.cache/node/corepack \
  corepack pnpm --filter "@workspace/calendar-remote" run build

FROM nginx:1.30.9-alpine
ARG MODULE_VERSION=1.0.0
COPY infra/nginx/base.conf /etc/nginx/nginx.conf
COPY infra/nginx/static.conf /etc/nginx/conf.d/default.conf
COPY infra/nginx/publish.sh /publish.sh
COPY --from=build /src/apps/calendar-remote/dist /release/calendar/${MODULE_VERSION}
RUN mkdir -p /srv/modules/calendar && chown nginx:nginx /srv/modules/calendar
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --retries=6 CMD ["wget", "-q", "--spider", "http://127.0.0.1:8080/healthz"]
CMD ["sh", "/publish.sh"]
