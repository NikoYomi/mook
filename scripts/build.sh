#!/usr/bin/env bash
# Mook 一键构建脚本（Linux / macOS）
set -e
cd "$(dirname "$0")/.."

echo "==> 构建前端（输出到 web/dist，供 go:embed 内嵌）"
cd frontend
npm ci
npm run build
cd ..

echo "==> 构建后端（单二进制，内嵌前端）"
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o mook ./cmd/mook

echo "==> 完成：后端产物 ./mook（已内嵌前端）"
echo "==> 运行：MOOK_DATA=./data ./mook"
