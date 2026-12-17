#!/bin/sh
# Mook 容器入口：以 root 启动时修正数据目录 / Socket 目录属主，然后降权到 mook 用户运行。
# 这样既兼容旧版（root 运行）遗留的数据卷，也兼容 fnOS 由套件用户创建的绑定目录。
set -e
if [ "$(id -u)" = "0" ]; then
  if [ -n "$MOOK_DATA" ]; then
    mkdir -p "$MOOK_DATA" 2>/dev/null || true
    chown -R mook:mook "$MOOK_DATA" 2>/dev/null || true
  fi
  if [ -n "$MOOK_SOCKET" ]; then
    sockdir=$(dirname "$MOOK_SOCKET")
    mkdir -p "$sockdir" 2>/dev/null || true
    chown mook:mook "$sockdir" 2>/dev/null || true
  fi
  exec su-exec mook:mook /app/mook "$@"
fi
exec /app/mook "$@"
