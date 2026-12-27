# Build context: services/
FROM golang:1.27.5-alpine AS build
WORKDIR /src
COPY platform platform
COPY workspace-bff workspace-bff
WORKDIR /src/workspace-bff
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
  CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /server ./cmd/server

FROM scratch
COPY --from=build /server /server
USER 65532:65532
ENV LISTEN_ADDR=0.0.0.0:8080
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --retries=6 CMD ["/server", "health"]
ENTRYPOINT ["/server"]
