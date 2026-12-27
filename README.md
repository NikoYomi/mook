# 🗄️ Mook

<p align="center">
  <img src="frontend/public/icon.png" alt="Mook" width="120" />
</p>

[![Version](https://img.shields.io/badge/version-v0.6.2-34c759.svg)](https://github.com/NikoYomi/mook)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](#-license)
[![Architecture](https://img.shields.io/badge/arch-amd64%20%7C%20arm64-informational.svg)](#-docker-%E9%83%A8%E7%BD%B2)
[![Docker](https://img.shields.io/badge/docker-ghcr.io/nikoyomi/mook-2496ED.svg)](#-docker-%E9%83%A8%E7%BD%B2)

> **支持AI的自托管 SSH 终端与服务器管理工具。** 

---

## 📖 项目简介

Mook 是一个**自托管**的服务器运维工作台：把 Web SSH 终端、服务器监控、SFTP 文件管理和 AI 辅助融为一体，部署后只需一个网页入口即可集中管理所有 VPS。

- **一次部署，随处管理**：Docker 单容器启动，数据持久化（SQLite）
- **浏览器即终端**：基于 xterm.js 的 Web SSH，多标签并行会话、自动重连、原生复制粘贴
- **AI 写在骨子里**：对接 OpenAI 兼容接口，支持大模型辅助

**当前版本：v0.6.2** 

> 📖 **完整使用介绍**：[Mook —— 免费开源的自托管 AI 中端页面](https://blog.snty.de/archives/mookmian-fei-kai-yuan-de-aizhong-duan-ye-mian)

---

## 📸 项目截图

**多套主题配色**（暗色 / 亮色 / Claude / ChatGPT / DeepSeek，可在「设置 → 通用设置 → 主题」中切换）

| 暗色（默认） | 亮色 |
| --- | --- |
| ![暗色主题](docs/screenshots/theme-dark.png) | ![亮色主题](docs/screenshots/theme-light.png) |

| Claude | ChatGPT | DeepSeek |
| --- | --- |
| ![Claude 主题](docs/screenshots/theme-claude.png) | ![ChatGPT 主题](docs/screenshots/theme-chatgpt.png) | ![DeepSeek 主题](docs/screenshots/theme-deepseek.png) |

---

## ✨ 核心功能

- 🔐 **账号密码登录**：用户名由环境变量 `MOOK_USERNAME` 决定（默认 `admin`），初始密码 `admin123456`（可用 `MOOK_PASSWORD` 预设），登录后可在设置页修改密码
- 🖥️ **Web SSH 终端**：xterm.js，多标签并行会话、断线检测与自动重连、回显行自动标绿、`Ctrl+Shift+C` 复制、背景纹理轮动与自定义上传
- 📊 **服务器监控面板**：实时延迟 / CPU / 内存 / 硬盘 使用率
- 📁 **SFTP 文件管理**：浏览 / 上传 / 下载 / 新建目录 / 重命名 / 删除
- 🏷️ **服务器管理**：支持增删改、密码 / 私钥认证、一键复制 IP、上次连接时间
- 🤖 **AI 助手**：OpenAI 兼容接口（DeepSeek / OpenAI / Gemini / Kimi / 智谱 / 小米 Mimo / 通义千问 / Ollama / 自定义厂商），自动获取模型，保留沟通历史
- 💾 **备份与还原**：一键导出 / 导入全部服务器、AI 设置与常用命令
- 🎨 **主题与多语言**：暗色 / 亮色 / Claude / ChatGPT / DeepSeek / 跟随系统 六套主题，中 / 英界面切换
- 🧾 **审计日志**：记录 Agent 通过访问密钥对服务器执行的操作（命令、文件、服务器与常用命令管理），支持搜索、筛选与分页
- 🧭 **版本检查**：自动检测 GitHub 最新 Release，有新版本时在设置页提示
- 🔑 **访问密钥 + Agent 接口**：创建带权限范围的 API Key，让外部 Agent 通过 `/api/agent/*` 管理服务器、执行命令、读写文件、编辑常用命令
- 🐳 **单容器 Docker 部署**：端口 **5866**，数据持久化

---

## 🛠️ 技术栈

| 端     | 技术 |
| ------ | --- |
| 前端   | React 18 · TypeScript · Vite · Tailwind CSS 4 · xterm.js 5 · Zustand · react-router |
| 后端   | Go · 标准库 net/http · gorilla/websocket · golang.org/x/crypto（SSH）· pkg/sftp · modernc.org/sqlite（纯 Go 驱动） |
| 存储   | SQLite（单文件，随数据卷持久化） |
| 部署   | Docker 多阶段构建 · GitHub Actions 多平台镜像（amd64 / arm64）· GHCR / Docker Hub |

---

## 🐳 Docker 部署

### 前置要求

Docker 20.10+，支持 Linux / macOS / Windows（WSL2）。

### 方式一：使用发布镜像（推荐，免本机构建）

打 `v*` Tag 时由 GitHub Actions 自动构建并推送镜像（tag 含完整版本号、`主版本.次版本`、`latest` 与提交短 SHA，双平台 amd64/arm64）：

- **GHCR**：`ghcr.io/nikoyomi/mook`
- **Docker Hub**：`nikoyomi/mook`

新建 `docker-compose.yml`：

```yaml
services:
  mook:
    image: ghcr.io/nikoyomi/mook:latest   # 固定版本；升级时改为新版本号或 latest
    container_name: mook
    ports:
      - "5866:5866"        # 「宿主机端口 : 容器端口」
    volumes:
      - mook-data:/data    # 数据卷：SQLite 数据库与加密密钥均存于此
    environment:
      - MOOK_PORT=5866               # 与上方容器端口保持一致
      - MOOK_DATA=/data              # 数据目录（对应数据卷挂载点）
      # - MOOK_USERNAME=admin        # 可选：管理员用户名（默认 admin；只能在环境变量设置，网页不可修改）
      # - MOOK_PASSWORD=你的密码      # 可选：初始管理员密码（默认 admin123456；仅首次创建账号时生效）
    restart: unless-stopped

volumes:
  mook-data:               # 具名数据卷，compose down 不会删除数据
```

### 方式二：本地源码构建

仓库自带 `docker/Dockerfile` 与 `docker/docker-compose.yml`（三段式构建），在项目 `docker/` 目录下：

```bash
docker compose up -d --build
```

访问 `http://localhost:5866`，使用默认账号 `admin` / 初始密码 `admin123456` 登录，首次登录后请尽快在「设置 → 通用设置 → 修改登录密码」中修改密码。

### 常用命令

```bash
docker compose up -d                 # 启动
docker compose logs -f mook          # 查看日志
docker compose down                  # 停止（保留数据）
docker compose down -v               # 停止并删除数据卷（慎用）
docker compose pull && docker compose up -d   # 升级到新版本
```

> HTTPS：建议通过 Caddy / Nginx 反向代理启用，生产环境勿将 5866 直接暴露公网。

### 🌐 网络与构建源

默认使用 GitHub 官方 / 原生源构建，GitHub Actions 环境下无需任何镜像即可完成构建：

| 依赖 | 默认源 |
| --- | --- |
| Docker 基础镜像 | `docker.io/library` |
| Go 模块 | `https://proxy.golang.org,direct` |
| npm 包 | `https://registry.npmjs.org` |

国内网络环境下，可通过环境变量覆盖为国内源（`BASE_IMAGE` / `NPM_REGISTRY` / `GOPROXY` 三个构建参数，或 compose 的 `MOOK_REGISTRY` / `MOOK_NPM_REGISTRY` / `MOOK_GOPROXY`）：

```bash
MOOK_REGISTRY=<国内 Docker 镜像仓库>/library \
MOOK_NPM_REGISTRY=https://registry.npmmirror.com \
MOOK_GOPROXY=https://goproxy.cn,direct \
docker compose up -d --build
```

> `MOOK_REGISTRY` 只影响 Docker 基础镜像；Go 模块与 npm 分别由 `MOOK_GOPROXY`、`MOOK_NPM_REGISTRY` 控制。

---

## 💻 本地开发（免 Docker）

环境要求：Node 20+、Go 1.23+。

```bash
# 终端 1：后端（端口 5866，仓库根目录执行）
MOOK_DATA=./data go run ./cmd/mook        # 可另设 MOOK_DATA 指定数据目录

# 终端 2：前端（Vite 开发服务器，代理到 5866）
cd frontend
npm ci
npm run dev
```

前端访问 `http://localhost:5173`（`npm run build` 即 `tsc --noEmit && vite build`，产物输出到 `web/dist`）。

默认登录账号为 `admin`、初始密码 `admin123456`（可用 `MOOK_USERNAME` / `MOOK_PASSWORD` 环境变量覆盖初始值）。

一键构建发布包：

```bash
./scripts/build.sh      # Linux / macOS
.\scripts\build.ps1     # Windows
```

构建后前端产物输出到 `web/dist` 并通过 `go:embed` 内嵌进后端单二进制 `./mook`（Windows 为 `mook.exe`），部署只需分发这一个文件。

目录结构：

```text
mook/
├── cmd/mook/       # Go 入口（配置、路由、TCP + Unix Socket、优雅关闭）
├── internal/       # Go 后端核心
│   ├── api/            # HTTP 路由、中间件与 handlers（含 stats/files/agent/backup/keys）
│   ├── auth/           # 登录 / 会话 / 限流 / API Key
│   ├── store/          # SQLite 持久化（WAL + 版本化迁移）
│   ├── sshx/           # SSH 连接 + TOFU 主机指纹校验
│   ├── ws/             # 终端 WebSocket 桥接
│   ├── ai/             # OpenAI 兼容 AI 调用
│   ├── crypto/         # AES-GCM / PBKDF2 / 随机数
│   └── config/         # 环境变量配置
├── web/            # go:embed 前端产物（web/dist）
├── frontend/       # React + TypeScript + Tailwind + xterm.js
├── plugins/        # dsh-mook-skill 插件（DeepSeek Harness）
├── mcp/            # MCP 服务器（Node）
├── fnos/           # 飞牛 fnOS .fpk 套件源码
├── docker/         # Dockerfile 与 docker-compose
├── docs/           # 文档（API 一览）
└── scripts/        # 构建脚本
```

---

## ⚙️ 环境配置

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `MOOK_PORT` | `5866` | HTTP 服务端口 |
| `MOOK_DATA` | `./data` | 数据目录（SQLite 与密钥） |
| `MOOK_DIST` | 空（内嵌前端） | 可选：覆盖内嵌前端，改为从指定目录提供静态资源 |
| `MOOK_USERNAME` | `admin` | 管理员登录用户名。**只能通过环境变量设置**，不能在页面修改；修改后重启生效，数据库中的管理员用户名会同步为该值（保留原密码） |
| `MOOK_PASSWORD` | 空 | 可选：首次创建管理员时的初始密码（至少 8 位）。不设置时初始密码为 `admin123456`；仅在数据库还没有用户时生效，已有账号密码不会被覆盖 |
| `MOOK_SECRET` | 自动生成 | 可选：凭据加密密钥 |
| `MOOK_TRUST_PROXY` | 空 | 可选：置 `1` 时采信 `X-Forwarded-For`。**仅在应用前面确实有可信反向代理时开启**，否则该头可被伪造，按 IP 的登录限流会被绕过 |
| `MOOK_SSH_HOSTKEY` | `tofu` | SSH 主机指纹校验：`tofu` 首次连接信任并记录指纹，之后不匹配拒绝；`off` 恢复旧版不校验行为 |
| `MOOK_BASE_PATH` | 空 | 可选：外部访问前缀（如 `/app/mook`，飞牛统一网关用） |
| `MOOK_SOCKET` | 空 | 可选：额外监听的 Unix Socket 路径（飞牛统一网关用） |

### 🤖 AI 配置

在「设置 → AI 助手」页填写（支持 DeepSeek、OpenAI、Gemini、Kimi、智谱、Ollama 及自定义厂商）：

- **选择厂商**：下拉选择，或选「自定义」填写厂商名与接口地址
- **API Key**：填写后自动获取该密钥支持的模型
- **模型**：下拉选择获取到的模型，或切换为手动输入

未配置 API Key 时 AI 功能不可用，不影响 SSH 使用。

### 🔒 安全说明

- 密码使用 bcrypt 哈希；SSH 密码、私钥、AI Key 均加密存储
- 默认账号 `admin` / 初始密码 `admin123456`（可用 `MOOK_PASSWORD` 预设）；**首次登录后请立即在设置页修改密码**，修改后所有已登录会话失效
- 登录限流：5 次失败锁定 15 分钟（重启容器可重置）；会话有效期 6 小时
- 建议通过 Caddy / Nginx 反向代理启用 HTTPS
- SSH 主机指纹采用 TOFU（首次信任并记录，之后不匹配拒绝；可用 `MOOK_SSH_HOSTKEY=off` 关闭）

---

## 🔌 Mook 插件（外部 Agent 接入）

Mook 可以把托管能力交给外部 Agent —— 在 **设置 → 访问密钥** 创建一个带权限范围的密钥，
Agent 就能通过 `/api/agent/*` 管理服务器、执行命令、读写文件、编辑常用命令。

配套插件 **dsh-mook-skill**（本仓库 `plugins/dsh-mook-skill/`）让
**DeepSeek Harness** 的 Agent 开箱即用（宿主插件：14 个工具 + 技能文档 + 设置页）：

```bash
dsh plugin --profile web add ./plugins/dsh-mook-skill
```

然后在 Mook 里建密钥，并配置两个环境变量：

```bash
export MOOK_URL=http://你的地址:5866    # 不要尾斜杠
export MOOK_API_KEY=mk_你的密钥
```

| 需要的密钥权限 | 能做什么 |
| --- | --- |
| `servers:read` / `commands:read` | 查看服务器与常用命令（**新建密钥默认只有这两项**） |
| `commands:write` | 增删改常用命令 |
| `servers:write` | 增删改服务器 |
| `servers:exec` | ⚠️ 远程执行命令、读写文件 —— 等于交出 shell，默认不勾选 |

> 技能与 MCP 的详细安装、接口字段、排错见插件仓库的 README 与 `skills/mook/`。
> 账户与备份接口**刻意不对外开放**，Agent 只能操作服务器与常用命令。

---

## 🗺️ 开发路线

- ✅ v0.1 —— 基础 SSH 终端 + AI 助手
- ✅ v0.2 —— 监控面板 + SFTP 文件管理 + 多标签会话 + AI 自动获取模型 + CI/CD 发布
- ✅ v0.2.1 —— 主题系统 / 中英双语 / 终端体验与监控采集打磨
- ✅ v0.2.2 —— 服务器拖拽排序 / 常用命令使用计数与置顶 / 请求日志
- ✅ v0.2.3 —— Docker Hub 双源发布 / 按钮提示 / 终端页脚与内边距
- ✅ v0.2.4 —— 登录页品牌 / 下拉宽度修正 / 新增终端背景
- ✅ v0.2.7 —— Mook 助手提示词升级 / 命令精准提取 / 断开自动清空 AI 输出
- ✅ v0.2.8 —— AI 对话按标签隔离 / 服务器延迟与信息修复 / AI 富文本输出与命令块发送 / 新增厂商
- ✅ v0.2.9 —— 飞牛 fnOS 应用包（.fpk）+ 统一网关接入 + 多平台 Release 产物
- ✅ v0.2.6 —— 备份跨环境还原修复（凭据随备份重加密）/ 提示改悬浮 Toast
- ✅ v0.3.0 —— 发布产物精简为 3 个并统一命名 / Windows 真安装程序 / 终端选中即复制与双击粘贴
- ✅ v0.3.1 —— 安全修复：登录限流恢复生效 / 限流内存回收 / 可信代理开关 / 口令下限与 Cookie 加固
- ✅ v0.4.0 —— 访问密钥（API Key）+ Agent 接口 + MCP 服务器，外部 Agent 可接入管理服务器与常用命令
- ✅ v0.4.3 —— 飞牛 fnOS 套件版开放宿主机端口（安装向导选端口），外部 Agent / 插件可直连
- ✅ v0.4.5 —— 修复套件版直连端口 404：TCP 侧同时接受带前缀与不带前缀的路径
- ✅ v0.4.6 —— 访问密钥弹窗的 MOOK_URL 改用实际访问地址，不再写死 5866
- ✅ v0.5.0 —— 架构现代化：单二进制内嵌前端 / 版本化迁移 / 安全加固（TOFU 主机指纹、Origin 校验、安全头、备份去明文）/ 全新 UI 与 6 套主题 / 审计日志 / AI 沟通历史 / 版本检查 / 移动端适配 / 侧栏拖拽 / 项目外黑盒测试
- ✅ v0.5.1 —— 版本注入与更新弹窗 / 常用命令按主机分配 + 命令管理页 / 移动端触控快捷键工具栏
- ✅ v0.5.2 —— Agent 自动发现 + 浏览器一键授权（可选密钥有效期）/ 三档权限模式 / 设置页精简
- ✅ v0.5.3 —— 深色主题背景优化（深蓝夜空 + 闪烁星尘 + 偶尔流星）/ 终端、命令页与审计页细节优化
- ✅ v0.5.4 —— 更新弹窗直接显示更新内容 / 账户菜单版本号红点与项目链接
- ✅ v0.5.5 —— 深蓝磨砂卡片 / 自动更新开关与检测修复 / 审计命令框等宽 / 终端默认本机筛选
- ✅ v0.5.6 —— 4 主题 × 白天/夜间（DeepSeek 新暗色）/ 顶栏外观切换与页脚 / 设置与命令页优化
- ✅ v0.6.0 —— 全新图标（完整 Logo + 单字母 favicon）/ 登录页放大动态 Logo / 顶栏外观按钮改为纯图标
- ✅ v0.6.1 —— 服务器卡片改版（悬停操作 / 拖拽动画 / 复制 IP）/ 终端背景改为主题纹路 / 断开重试提示居中 / 细节优化
- ✅ v0.6.2 —— 登录与访问控制统一（默认账号 admin / 初始密码 admin123456；用户名仅由 MOOK_USERNAME 决定、不可在页面修改；登录页支持用户名 + 密码；设置页保留修改密码）

---

## 📄 更新日志

### v0.6.2

**登录与访问控制统一**

- 默认账号 `admin` / 初始密码 `admin123456`（可用 `MOOK_PASSWORD` 预设，仅首次创建账号时生效）；首次启动自动创建管理员，登录页不再强制首次设置密码
- 用户名只能由环境变量 `MOOK_USERNAME` 决定（默认 `admin`）：修改后重启生效，数据库中的管理员用户名自动同步（保留原密码、会话与其他数据）；设置页移除修改用户名区块，`POST /api/me/username` 返回 403
- 登录页新增用户名输入（预填配置的用户名）+ 密码输入；设置页保留修改登录密码（修改后所有已登录会话失效）
- 已有数据库升级：原密码、会话、服务器等数据保持不变，仅管理员用户名同步为 `MOOK_USERNAME`；`GET /api/setup/status` 新增 `username`，`POST /api/setup` 保留兼容并返回 403

### v0.6.1

**界面细节与终端体验优化**

- 服务器卡片改版：标签、认证方式、相对连接时间与紧凑「连接」按钮；桌面端悬停才显示复制 IP、拖拽手柄与 ⋯ 菜单（上移 / 下移 / 编辑 / 删除），触屏设备常驻显示；拖拽排序带实时让位动画与虚线落点提示；复制按钮只复制纯 IP
- 终端背景改为主题纹路：系统自带 8 款（「无纹路」及圆点 / 电路板 / 星空 / 深海 / 晚霞 / 霓虹 / 碳纤）仅作为半透明纹路叠加在主题自带背景上，不再自带底色；终端前景与 ANSI 配色随主题白天 / 夜间切换；仅上传的自定义图片覆盖整个背景
- 终端断开提示：`重新尝试！` 按钮居中显示在终端顶部状态栏（名称与切换背景按钮之间）；移除顶栏原重试 / 重新连接按钮与错误条
- 设置 → 关于：Logo 更新为新版 Mook 图标；移除「自动检查更新」开关与说明，固定为启动时及每 6 小时自动检查
- AI 沟通历史：长提问默认折叠为 2 行，可展开全文 / 收起

### v0.6.0

**全新图标与登录页动效**

- 全新 Mook 图标：深蓝灰底 `#0d121d`、绿色提示符与光标、`> mook` 字样；同步更新网页、fnOS 套件、Windows 程序与 README 图标
- favicon 改为单字母 `m` 简化版（避免小尺寸下文字看不清），新增 256px PNG favicon
- 登录页 Logo 放大（手机 112px / 桌面 128px）并加入进场动效：提示符描边 → `mook` 逐字打出 → 光标闪烁；支持「减少动态效果」
- 顶栏外观切换按钮去掉文字，改为纯图标圆形按钮

### v0.5.6

**主题体系重构与界面优化**

- 主题改为 4 个主题 × 白天/夜间：**原生**（白天亮色 / 夜间深蓝夜空 + 翡翠绿）、**Claude**（暖米白 / 暖炭底 + 珊瑚橙）、**GPT**（白底 / ChatGPT 深灰 + OpenAI 绿）、**DeepSeek**（中性纸底 / 近黑底 + 冷蓝光）；旧设置自动迁移
- 顶栏最右侧新增单个外观按钮：点击循环 **自动 → 白天 → 夜间**（自动按本地时区 06:00–17:59 为白天，其余为夜间）
- 全局页脚：© 2025 - 2026 NikoYomi · Mook 版本号（链接 GitHub，检测到更新时显示提醒）
- 界面精简：设置弹窗更紧凑；账户菜单重排；常用命令表单去掉多余说明与标签星号；命令管理页新增「编辑 / 完成」开关，默认隐藏勾选框与编辑/删除按钮
- 终端光标 / 选区 / ANSI 绿随主题动态变化；星尘与流星仅在「原生 · 夜间」显示

### v0.5.5

**界面质感与更新检测修复**

- 深色主题卡片改为深蓝磨砂玻璃效果（半透明深蓝底 + 淡蓝渐变 + 蓝色细描边 + 深色投影 + 轻微毛玻璃），设置页卡片同步调整，不再发灰发白
- 修复「自动检查更新」开关 UI；打开开关时立即强制检查；「已是最新版本」可点击重新检查；后端版本缓存从 30 分钟缩短为 5 分钟，新版本发布后可更快检测到
- 审计页命令框改为占满卡片整行、左右内边距相等，所有卡片命令框宽度一致
- 终端页常用命令筛选默认选中「本机」

### v0.5.4

**更新提醒体验优化**

- 更新弹窗直接显示更新内容：`/api/version` 新增 `release_notes`（读取 GitHub Release 正文，过长截断）；弹窗新增「更新内容」区域并用轻量 Markdown 渲染，可滚动查看，Docker 用户拉取新镜像即可升级
- 账户菜单底部「Mook vX」：检测到新版本时显示小红点；点击整行跳转到 GitHub 项目主页

### v0.5.3

**深色主题背景与界面细节优化**

- 深色主题背景：去掉近黑纯色与绿色极光，改为深蓝夜空渐变（中心压暗、边缘淡蓝光）；新增 Canvas 星尘（三层视差、白↔绿闪烁、自然飘动、随机星团分布、鼠标轻微视差）与偶尔划过的流星；卡片 / 弹窗 / 导航 / 输入框去掉发白高光与内发光，改为纯深蓝表面 + 细边框 + 克制的暗色阴影（浅色 / Claude / ChatGPT / DeepSeek 主题不变）
- 终端侧栏常用命令筛选顺序改为：本机 → 通用 → 全部
- 常用命令表单的分类输入框下方显示已有分类标签，可点击选择，也可直接输入新分类
- 命令管理页桌面端改为一行 2–3 列的网格布局
- 审计页筛选栏（搜索、操作类型、服务器）改为等宽并占满整行

### v0.5.2

**Agent 接入体验优化（DSH 插件 1.1.1）**

- 自动发现 Mook：插件启动后自动探测 `MOOK_URL` / `http://127.0.0.1:5866` / `localhost` / `host.docker.internal`，无需手填地址（跨机器部署仍可在高级设置手动指定）
- 浏览器一键授权（设备配对流程）：设置页点击「打开 Mook 授权」→ 在 Mook 授权页确认权限与**密钥有效期**（7 天 / 30 天 / 90 天 / 1 年 / 永不过期）→ 插件自动领取密钥并存入 dsh 凭据库，不再需要手工创建/复制密钥
- 三档权限模式：只读（默认）/ 可操作 / 完全控制，自动映射密钥 scope 与工具分组；权限模式始终作为工具上限（只读模式不会被旧版逐工具开关绕过）；切换模式权限不足时自动引导重新授权
- 手动密钥自省：新增 `GET /api/agent/me`，手动填写的密钥也能同步真实权限范围与有效期，切换权限模式时正确判断是否需要重新授权
- 设置页精简：4 张卡合并为「连接状态 + 权限模式」主卡，地址 / 手动密钥 / 按组工具开关 / 清除数据折叠进「高级设置」；需要重新授权时直接显示授权面板
- 修复：内嵌技能补上 DSH 要求的 `source` / `provider` 字段（`skill("mook")` 不再报 `source must be a string`）；测试连接不再返回恒为 `false` 的 `online` 字段
- Mook 新增 `GET /api/agent/info`、`GET /api/agent/me`、`POST /api/agent/pair/start`、`POST /api/agent/pair/status` 与 `/api/pair/{code}` 授权页接口/页面

### v0.5.1

**吸收社区 PR 反馈的优化**（感谢 [@xuebkgithub](https://github.com/xuebkgithub) 的 PR #2 / #3 与 [@Oliver714](https://github.com/Oliver714) 的 PR #4）

- 版本与更新（参考 PR #2）：发布构建通过 `-ldflags` 注入 tag 版本号（CI 自动注入）；登录后发现新版本弹窗（查看新版本 / 稍后提醒 / 此版本不再提示）；关于页新增「自动检查更新」开关；手动检查强制刷新缓存（`GET /api/version?force=1`）；界面版本号优先显示后端版本
- 常用命令按主机分配（参考 PR #3）：命令适用范围支持「通用」或「指定主机」；终端右侧栏只显示当前主机可用的命令，并可按「全部 / 本机 / 通用」筛选；新增「命令」管理页（`/commands`），支持搜索、按主机筛选、批量设为通用 / 分配主机 / 删除；新增单条命令增删改接口，避免网页端与 Agent 同时编辑互相覆盖；Agent API / MCP 支持 `scope`、`server_ids` 与按主机过滤；备份还原自动重映射主机关联
- 移动端终端增强（参考 PR #4）：触屏设备新增可展开的「快捷键」工具栏（唤起软键盘、单次 Ctrl / Alt 修饰键、Esc / Tab / 方向键、^C / ^D / ^L / ^Z 与常用符号）；软键盘弹出时同步可视视口高度，避免终端输入区被遮挡

### v0.5.0

**现代化重构（行为兼容）**

- 后端：`cmd/mook` + `internal/*` 分层；`go:embed` 单二进制内嵌前端；SQLite WAL + `PRAGMA user_version` 版本化迁移；HTTP 超时与优雅关闭；recover / 安全响应头 / 请求体上限中间件
- 安全修复：SSH 主机指纹 TOFU 校验（`MOOK_SSH_HOSTKEY=off` 可关闭）；`GET /api/backup` 不再返回明文凭据；WebSocket Origin 同源校验；修改密码后全部会话失效；未知 `/api/*` 返回 JSON 404
- 缺陷修复：监控 CPU 百分比恒为 -1；自定义 AI 厂商 Key 无法持久化；连接池泄漏/失效；备份还原事务化；Agent 命令 `pinned` 省略时保持原值；更新服务器省略 `auth_type`/`tags` 保持原值；AI 模型列表改 POST（密钥不进查询串）
- 前端：全新视觉与 6 套主题（暗色 / 亮色 / Claude / ChatGPT / DeepSeek / 跟随系统）；移动端与横屏适配；终端侧栏可拖动调整宽度并记忆；设置弹窗重排；终端背景更新（深海 / 晚霞 / 霓虹 / 碳纤）；AI 设置概览卡与沟通历史；`React.lazy` + 分包（首屏不加载 xterm/设置）；401 全局处理；终端标签 key 冲突修复；Modal 焦点陷阱/Esc；响应式侧栏；键盘排序按钮；版本号统一
- 新功能：审计日志页面（记录 Agent 操作，支持搜索 / 筛选 / 分页 / 清空）；版本检查与更新提示（关于页显示最新版本、设置侧栏红点）；AI 沟通历史持久化
- 修复：SFTP 频繁 `connection reset by peer`（复用 SSH 连接池 + 握手重试 + keepalive）；永久密钥误显示「已过期」；移动端账户菜单被页面元素遮挡 / Toast 过窄 / iOS 输入框自动放大；有限期密钥显示到期时间
- 工程：黑盒行为测试（项目外 `tests/`）；Docker 非 root 运行 + HEALTHCHECK；`npm ci` / `go mod download` 可复现构建；CI 只在 tag 时推送镜像

### v0.4.0

> 本次新增**外部 Agent 接入能力**：Agent 通过访问密钥调用 Mook，管理托管的服务器与常用命令。

- **访问密钥（API Key）**：设置页新增「访问密钥」标签，可创建 / 撤销 / 删除密钥，按权限（scope）与有效期精细授权
  - 密钥格式 `mk_` + 48 位随机十六进制，服务端只存 SHA-256 摘要，**明文仅创建时显示一次**
  - 五项权限：`servers:read` / `servers:write` / `servers:exec` / `commands:read` / `commands:write`，亦支持 `*`
- **Agent 接口 `/api/agent/*`**：14 个接口覆盖服务器增删改查与实时状态、远程命令执行、SFTP 读写文件、常用命令增删改查
  - 鉴权支持 `Authorization: Bearer <key>` 与 `X-API-Key: <key>`
  - 远程执行默认超时 60 秒、上限 600 秒；读文件上限 1 MiB
  - 面向浏览器会话的接口与密钥鉴权**并存但隔离**，账户改密与备份导出等高风险操作**不对外开放**
- **MCP 服务器**：仓库新增 `mcp/` 目录，开箱即用的 MCP 服务器把上述接口封装成 14 个工具，配置 `MOOK_URL` 与 `MOOK_API_KEY` 即可接入
- **配套插件 [dsh-mook-skill](https://github.com/NikoYomi/dsh-mook-skill)**：面向 DeepSeek Harness 的技能文档 + MCP 打包，`git clone` 后 `./install.sh` 一步装好（独立仓库维护）
- **常用命令支持单条增删改**：后端新增按 id 的读取 / 新增 / 更新 / 删除，Agent 改一条命令不再需要重写整份列表（前端原有的全量保存路径保持不变）
- 访问日志新增 `[agent]` 记录，**只记密钥 id、方法、路径与状态码**，不记录命令内容、主机与文件路径

### 更早版本

v0.1.0 – v0.4.6 的更新记录见 [GitHub Releases](https://github.com/NikoYomi/mook/releases)。

---

## 🙏 致谢

感谢以下社区贡献者的想法与 Pull Request（相关能力已在 v0.5.1 中按新架构实现）：

- [@xuebkgithub](https://github.com/xuebkgithub) —— [PR #2](https://github.com/NikoYomi/mook/pull/2)（版本号单一来源 + GitHub Release 更新检查与提示）、[PR #3](https://github.com/NikoYomi/mook/pull/3)（常用命令按主机分配 + 集中管理页）
- [@Oliver714](https://github.com/Oliver714) —— [PR #4](https://github.com/NikoYomi/mook/pull/4)（手机端终端布局与触控快捷键）

也感谢所有使用、反馈和支持 Mook 的朋友。

---

## 📄 License

[MIT](LICENSE) © 2026 NikoYomi

---

## 🤝 开发 / 贡献指南

欢迎贡献！请先阅读 `计划/AI开发规范.md` 了解项目约定。

**快速开始**：
1. Fork 本仓库
2. 克隆到本地：`git clone https://github.com/你的用户名/mook.git`
3. 按照「本地开发」部分启动前后端
4. 创建功能分支：`git checkout -b feature/your-feature`
5. 提交更改：`git commit -m "feat: add your feature"`
6. 推送分支：`git push origin feature/your-feature`
7. 创建 Pull Request

**注意事项**：
- 测试文件请放入 `测试环境/` 目录，不要放入 `项目/mook/`
- 所有修改记录请写入 `计划/每日日志/` 目录
- 推送前请确保代码可通过 `go build` 和 `tsc --noEmit` 检查

---

## 📚 文档

- [完整使用介绍（博客）](https://blog.snty.de/archives/mookmian-fei-kai-yuan-de-aizhong-duan-ye-mian)
- [API 一览](docs/API.md)
- [MCP 服务器（外部 Agent 接入）](mcp/README.md)
- [插件 dsh-mook-skill（DeepSeek Harness 技能 + MCP）](https://github.com/NikoYomi/dsh-mook-skill)
- 开发变更记录保存在本地工作区「计划」文件夹（不随仓库发布）