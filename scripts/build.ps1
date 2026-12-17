# Mook 一键构建脚本（Windows）
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host "==> 构建前端（输出到 web/dist，供 go:embed 内嵌）"
Push-Location (Join-Path $root "frontend")
npm ci
npm run build
Pop-Location

Write-Host "==> 构建后端（单二进制，内嵌前端）"
$env:CGO_ENABLED = "0"
go build -trimpath -ldflags="-s -w" -o mook.exe ./cmd/mook

Write-Host "==> 完成：后端产物 mook.exe（已内嵌前端）"
Write-Host "==> 运行：$env:MOOK_DATA='./data'; .\mook.exe"
