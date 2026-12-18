# ---------- 构建参数：可用 compose 环境变量或 --build-arg 覆盖 ----------
ARG BASE_IMAGE=docker.io/library
ARG NPM_REGISTRY=https://registry.npmjs.org
ARG GOPROXY=https://proxy.golang.org,direct

# ---------- 阶段 1：构建前端（输出到 web/dist，由后端 go:embed 内嵌） ----------
FROM ${BASE_IMAGE}/node:26-alpine AS frontend
ARG NPM_REGISTRY
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --registry=${NPM_REGISTRY} --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---------- 阶段 2：构建后端（内嵌前端，单二进制） ----------
FROM ${BASE_IMAGE}/golang:1.26-alpine AS backend
ARG GOPROXY
ARG VERSION=""
WORKDIR /src
COPY go.mod go.sum ./
RUN GOPROXY=${GOPROXY} go mod download
COPY cmd ./cmd
COPY internal ./internal
COPY web ./web
COPY --from=frontend /app/web/dist ./web/dist
# 版本号默认取代码中的值；发布构建通过 --build-arg VERSION=<tag版本> 注入
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w ${VERSION:+-X mook/internal/version.Version=${VERSION}}" -o /out/mook ./cmd/mook

# ---------- 阶段 3：运行 ----------
FROM ${BASE_IMAGE}/alpine:3.24
RUN apk add --no-cache ca-certificates tzdata wget su-exec \
    && addgroup -S mook \
    && adduser -S -G mook -u 10001 mook \
    && mkdir -p /data \
    && chown mook:mook /data
WORKDIR /app
COPY --from=backend /out/mook /app/mook
COPY docker/entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh
ENV MOOK_PORT=5866
ENV MOOK_DATA=/data
EXPOSE 5866
VOLUME ["/data"]
# 入口脚本以 root 启动时先修正数据/Socket 目录属主（兼容旧数据卷与 fnOS 绑定目录），再降权到 mook 运行
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${MOOK_PORT:-5866}/api/setup/status" || exit 1
ENTRYPOINT ["/app/entrypoint.sh"]
