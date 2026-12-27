# Mook API 一览

所有接口返回 JSON；除标注外均需要登录（Cookie 会话，有效期 6 小时）。

## 认证与账号

- 管理员账号在启动时自动创建：用户名来自环境变量 `MOOK_USERNAME`（默认 `admin`），初始密码来自 `MOOK_PASSWORD`（未设置时为默认密码 `admin123456`）。
- 已有数据库只同步用户名（`MOOK_USERNAME` 改动后重启生效），原密码哈希、会话与其他数据保持不变；用户名不能通过页面或接口修改。
- 首次登录后建议在设置页修改密码（`POST /api/me/password`），修改后该用户全部会话失效。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/setup/status | 公开。`{setup_required, username}`：账号启动时自动创建，通常 `setup_required=false`；`username` 为 `MOOK_USERNAME` 配置值（供登录页预填） |
| POST | /api/setup | 公开（旧版兼容）。`{password}`；账号已自动创建后返回 403 `系统已完成初始化` |
| POST | /api/login | 公开。登录 `{username, password}`（username 省略时默认 `MOOK_USERNAME`，默认 admin） |
| POST | /api/logout | 退出登录 |
| GET | /api/me | 当前用户 `{username}`（返回 `MOOK_USERNAME` 配置值） |

## 账户

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | /api/me/username | 已停用：固定返回 403（用户名由环境变量 `MOOK_USERNAME` 决定，不能在页面修改） |
| POST | /api/me/verify-password | 修改密码前验证当前密码 `{password}` |
| POST | /api/me/password | 修改密码 `{old_password, new_password}`（成功后该用户全部会话失效） |

## 服务器管理

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/servers | 服务器列表 |
| POST | /api/servers | 新增服务器 |
| PUT | /api/servers/{id} | 更新服务器 |
| DELETE | /api/servers/{id} | 删除服务器 |
| PUT | /api/servers/reorder | 拖拽排序 `{ids: [...]}` |
| GET | /api/servers/{id}/stats | 实时监控（延迟/CPU/内存/磁盘） |

服务器请求体：

```json
{
  "name": "我的 VPS",
  "host": "1.2.3.4",
  "port": 22,
  "username": "root",
  "auth_type": "password",
  "password": "xxx",
  "private_key": "",
  "tags": ["生产", "香港"]
}
```

- `auth_type` 为 `password` 时填写 `password`；为 `key` 时填写 `private_key`（PEM 私钥）
- 密码 / 私钥在服务端加密存储，接口永不返回明文

## 文件管理（SFTP）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/servers/{id}/files?path=/ | 列出目录 |
| GET | /api/servers/{id}/files/download?path=/x | 下载文件（流式） |
| POST | /api/servers/{id}/files/upload?dir=/x | 上传文件（multipart，字段名 `file`） |
| POST | /api/servers/{id}/files/mkdir | 新建目录 `{path}` |
| POST | /api/servers/{id}/files/rename | 重命名/移动 `{old_path, new_path}` |
| POST | /api/servers/{id}/files/remove | 删除文件/目录（目录递归）`{path}` |

文件列表返回：

```json
{
  "path": "/app",
  "entries": [
    { "name": "config.yml", "path": "/app/config.yml", "is_dir": false, "size": 128, "mod_time": "2026-08-13 10:00", "mode": "-rw-r--r--" }
  ]
}
```

## 常用命令

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/commands | 常用命令列表（`?server_id=` 只返回该主机可用的命令） |
| POST | /api/commands | 新增单条命令 `{name, command, category?, pinned?, scope?, server_ids?}` |
| PUT | /api/commands/{id} | 更新单条命令（只传要改的字段；`scope` 省略时保持原范围） |
| DELETE | /api/commands/{id} | 删除单条命令 |
| PUT | /api/commands | 全量保存（默认命令初始化 / 旧版备份还原用） |
| POST | /api/commands/{id}/use | 使用某条命令（计数 +1，用于自动排序） |

命令适用范围：`scope` 为 `"all"`（通用，所有主机可见，默认）或 `"hosts"`（仅 `server_ids` 中的主机可见；空数组表示「未关联主机」）。命令对象响应包含 `scope` 与 `server_ids` 字段。

## 备份与还原

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | /api/backup/export | 导出加密备份 `{password}`（服务器配置含凭据密文 + AI 设置 + 常用命令，整包口令加密） |
| POST | /api/backup/restore | 还原备份：加密版 `{password, data}` 或旧版明文 `{version, servers, settings, common_commands}` |
| GET | /api/backup | 导出结构备份（凭据保持服务端密文，不返回明文；可移植备份请用 POST /api/backup/export） |

备份文件结构（前端导出时整包使用口令加密，`data` 为密文）：

```json
{
  "version": 1,
  "exported_at": "2026-08-13T10:00:00Z",
  "servers": [ { "name": "...", "host": "...", "port": 22, "username": "root", "auth_type": "password", "password_enc": "...", "private_key_enc": "", "tags": ["生产"] } ],
  "settings": { "ai_base_url": "...", "ai_model": "...", "ai_api_key": "...", "ai_validated": "1", "ai_provider_keys": "{...}", "ai_custom_providers": "[...]" }
}
```

## AI

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/settings/ai | 读取 AI 设置（不返回 Key），含 `validated` 状态 |
| POST | /api/settings/ai | 保存 AI 设置 `{base_url, model, api_key}`，保存时自动校验连通性，返回 `{ok, validated, error}` |
| GET | /api/ai/models | 获取模型列表 `?base_url=&api_key=`（旧接口，兼容保留；api_key 省略时用已保存的密钥） |
| POST | /api/ai/models | 获取模型列表 `{base_url, api_key}`（推荐，避免密钥出现在查询串） |
| POST | /api/ai/command | 生成命令 `{prompt}` |
| POST | /api/ai/analyze | 分析日志 `{content}` |

`GET /api/settings/ai` 响应：

```json
{
  "base_url": "https://api.deepseek.com",
  "model": "deepseek-chat",
  "has_api_key": true,
  "validated": true,
  "custom_providers": [ { "name": "...", "base_url": "...", "model": "...", "has_api_key": true } ],
  "provider_keys": { "https://api.deepseek.com": true, "https://api.openai.com/v1": false }
}
```

说明：
- API Key 按厂商（规范化 `base_url`）独立加密存储，切换厂商不会互相覆盖；`provider_keys` 供前端切换厂商时显示各厂商密钥是否已配置。
- 备份导出采用口令加密（PBKDF2 + AES-256-GCM），忘记密码无法解密；导入时需输入同一密码。

## WebSocket

- 路径：`/ws/terminal?serverId=1`
- 客户端 -> 服务端：
  - `{"type":"input","data":"ls\n"}`
  - `{"type":"resize","cols":120,"rows":30}`
- 服务端 -> 客户端：
  - `{"type":"output","data":"..."}`
  - `{"type":"error","message":"..."}`
  - `{"type":"closed","reason":"..."}`

## 访问密钥（Agent 接入）

给外部 Agent（MCP 客户端 / 技能插件 / 自写脚本）使用的 API 密钥。密钥管理接口走浏览器 Cookie 会话，`/api/agent/*` 走密钥鉴权。

密钥格式：`mk_` + 48 位随机十六进制（共 51 字符）。服务端只保存 SHA-256 摘要，**明文仅在创建时返回一次**，之后无法再次读取。

### 密钥管理（需登录）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/keys/scopes | 可用权限清单（含名称、说明、是否高危） |
| GET | /api/keys | 密钥列表（不含明文，仅前缀） |
| POST | /api/keys | 创建密钥 `{name, scopes, expires_in_days}` |
| POST | /api/keys/{id}/revoke | 撤销密钥（保留记录，立即失效） |
| DELETE | /api/keys/{id} | 删除密钥记录 |

创建响应（`plaintext` 只出现这一次；下方为示例占位值，非真实密钥）：

```json
{
  "key": { "id": 1, "name": "运维 Agent", "prefix": "mk_01234567", "scopes": ["servers:read"], "created_at": "...", "last_used_at": "...", "expires_at": "...", "revoked": false },
  "plaintext": "mk_0123456789abcdef0123456789abcdef0123456789abcdef"
}
```

### 权限（scopes）

| 权限 | 说明 | 是否高危 |
| --- | --- | --- |
| servers:read | 查看服务器 | 否 |
| servers:write | 管理服务器（增删改） | 否 |
| servers:exec | 远程执行命令、读写文件 | 是 |
| commands:read | 查看常用命令 | 否 |
| commands:write | 管理常用命令（增删改） | 否 |

`*` 表示全部权限。

### 鉴权方式

两种请求头任选其一：

```
Authorization: Bearer mk_xxxxxxxx...
X-API-Key: mk_xxxxxxxx...
```

失败响应：`401`（缺少 / 无效 / 已撤销 / 已过期）、`403`（缺少权限，形如 `{"error":"密钥缺少权限：servers:exec"}`）。

### Agent 接口

| 方法 | 路径 | 所需权限 | 说明 |
| --- | --- | --- | --- |
| GET | /api/agent/me | 任意有效密钥 | 当前密钥元信息 `{id, name, prefix, scopes, created_at, expires_at}`（不含明文；永不过期时 `expires_at` 为空串） |
| GET | /api/agent/servers | servers:read | 服务器列表（不含凭据） |
| POST | /api/agent/servers | servers:write | 新增服务器 |
| GET | /api/agent/servers/{id} | servers:read | 服务器详情 + 实时状态 |
| PUT | /api/agent/servers/{id} | servers:write | 更新服务器（凭据留空表示不改） |
| DELETE | /api/agent/servers/{id} | servers:write | 删除服务器 |
| POST | /api/agent/servers/{id}/exec | servers:exec | 执行命令 `{command, timeout_sec}` |
| GET | /api/agent/servers/{id}/files | servers:exec | 列目录 `?path=/etc` |
| GET | /api/agent/servers/{id}/files/read | servers:exec | 读文件 `?path=/etc/hosts`（上限 1 MiB） |
| POST | /api/agent/servers/{id}/files/write | servers:exec | 写文件 `{path, content}` |
| GET | /api/agent/commands | commands:read | 常用命令列表（`?server_id=` 按主机过滤） |
| POST | /api/agent/commands | commands:write | 新增常用命令（支持 `scope` / `server_ids`） |
| PUT | /api/agent/commands/{id} | commands:write | 更新常用命令（支持 `scope` / `server_ids`） |
| DELETE | /api/agent/commands/{id} | commands:write | 删除常用命令 |
| POST | /api/agent/commands/{id}/use | commands:read | 使用计数 +1 |

执行命令响应（命令本身失败也返回 200，用 `ok` 区分）：

```json
{ "ok": true, "output": "Linux vps 6.1.0 ...", "timeout": 60 }
```

`timeout_sec` 默认 60，取值范围 1–600。

**刻意不对外开放**：账户设置（改密码）与备份导出还原属于高危操作，仅限浏览器 Cookie 会话，密钥无法访问；用户名由环境变量 `MOOK_USERNAME` 决定，不能修改。

### MCP 服务器

仓库 `mcp/` 目录提供一个即用的 MCP 服务器，把上述接口封装成 14 个工具：

```bash
cd mcp && npm install
```

客户端配置（Claude Desktop / Cursor 等）：

```json
{
  "mcpServers": {
    "mook": {
      "command": "node",
      "args": ["/绝对路径/mook/mcp/src/index.js"],
      "env": { "MOOK_URL": "http://192.168.1.10:5866", "MOOK_API_KEY": "mk_..." }
    }
  }
}
```


## v0.5.0 说明

- 新增 `POST /api/ai/models`（保留 GET 兼容）；前端改用 POST。
- `GET /api/backup` 不再解密凭据（凭据字段保持 `*_enc` 密文）。
- 所有响应带安全头（`X-Content-Type-Options: nosniff`、`X-Frame-Options: SAMEORIGIN`、`Referrer-Policy: no-referrer`）。
- 未知 `/api/*` 路径返回 `404 {"error":"接口不存在"}`。
- WebSocket `/ws/terminal` 校验 `Origin` 与 `Host` 同源（无 Origin 头的非浏览器客户端放行）。
- 修改密码后该用户全部会话失效（需重新登录）。
- `PUT /api/agent/commands/{id}` 的 `pinned` 改为可选：省略时保持原值。
- 新增环境变量 `MOOK_SSH_HOSTKEY`（`tofu` 默认：首次信任并记录主机指纹，不匹配拒绝；`off` 恢复旧版不校验行为）。


## v0.5.1 说明

- 常用命令新增适用范围：`scope` = `"all"`（通用）或 `"hosts"`（指定主机，配合 `server_ids`）。旧命令自动视为通用。
- 新增单条命令接口 `POST /api/commands`、`PUT /api/commands/{id}`、`DELETE /api/commands/{id}`；网页端日常增删改改用单条接口，避免全量覆盖冲掉 Agent 同时写入的命令。`PUT /api/commands` 保留用于默认命令初始化与旧版备份还原。
- `GET /api/commands` 与 `GET /api/agent/commands` 支持 `?server_id=`，只返回该主机可用的命令。
- Agent 新增/更新命令支持 `scope`、`server_ids`（更新时不传 `scope` 保持原范围；非法 `scope` 返回 400）。
- 删除服务器只解除命令与主机的关联，命令保留；若命令关联的主机全部被删除，会显示为「未关联主机」而不是变为全局可见。
- 备份包含命令适用范围；还原时按新服务器 id 重新映射关联。
- `GET /api/version` 支持 `?force=1` 强制刷新缓存（默认成功缓存 30 分钟、失败缓存 1 分钟）。
- 发布构建通过 `-ldflags "-X mook/internal/version.Version=<版本>"` 注入版本号（CI 在打 tag 时自动注入）。


## v0.5.2 说明

### Agent 自动发现

`GET /api/agent/info`（公开，无需登录）返回轻量实例信息，供插件自动识别 Mook：

```json
{ "app": "mook", "version": "0.5.2", "pairing": true, "pair_ttl_sec": 300, "pair_poll_interval_sec": 2 }
```

### Agent 配对授权（设备配对流程）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | /api/agent/pair/start | 公开 | 发起接入请求 `{client_name, scopes}`，返回 `{device_code, user_code, verify_path, expires_in, interval}` |
| POST | /api/agent/pair/status | 公开 | 轮询结果 `{device_code}` → `{status: pending/approved/denied/expired/invalid}`；批准后首次轮询返回一次性 `api_key` 与 `key` 元信息 |
| GET | /api/pair/{code} | 管理员会话 | 授权页读取请求详情 `{client_name, scopes, status, expires_at, expires_in}` |
| POST | /api/pair/{code}/approve | 管理员会话 | 批准接入 `{name, scopes, expires_in_days}`，按所选权限与有效期创建访问密钥 |
| POST | /api/pair/{code}/deny | 管理员会话 | 拒绝接入请求 |

- 配对请求 5 分钟内有效；批准后密钥明文只返回给插件一次，随后销毁记录。
- 权限可被管理员在授权页调整（预选插件请求的 scope）；`expires_in_days` 为 0 表示永不过期。
- 授权页地址：`/pair?code=<user_code>`（未登录会先跳转登录页，登录后返回授权页）。

### Agent 密钥自省

`GET /api/agent/me`（API 密钥鉴权，任意有效密钥可调）返回当前密钥的元信息，供插件在密钥为手动填写时也能判断权限范围与有效期：

```json
{ "id": 3, "name": "DeepSeek Harness", "prefix": "mk_ab12cd34ef", "scopes": ["servers:read", "commands:read"], "created_at": "2026-12-19T10:00:00Z", "expires_at": "2027-01-18T10:00:00Z" }
```

`expires_at` 为 `""` 表示永不过期；无效 / 过期 / 已撤销的密钥返回 401。


## v0.5.3 说明

本版本无 API 变更；为前端交互与深色主题背景优化（详见 README 更新日志）。


## v0.5.4 说明

- `GET /api/version` 响应新增 `release_notes` 字段：GitHub Release 正文（Markdown 文本，过长时截断到约 6000 字），供更新弹窗直接展示更新内容。


## v0.5.5 说明

- `GET /api/version` 版本检查缓存从 30 分钟缩短为 5 分钟（失败仍缓存 1 分钟）；其余为前端界面与交互调整。


## v0.5.6 说明

本版本无 API 变更；为前端主题体系重构（4 主题 × 白天/夜间）与界面优化。

## v0.6.0 说明

本版本无 API 变更；为全新图标、登录页 Logo 动效与顶栏外观按钮调整。

## v0.6.1 说明

本版本无 API 变更；为服务器卡片、终端纹路、断开重试提示与设置页细节调整。


## 账号与访问控制调整（2026-12-27，未发版）

- 新增环境变量 `MOOK_USERNAME`（默认 `admin`）：管理员用户名只能由环境变量设置，启动时自动同步到数据库；`POST /api/me/username` 停用并固定返回 403。
- 首次启动自动创建管理员账号（初始密码取 `MOOK_PASSWORD`，未设置时默认 `admin123456`），登录页不再有首次初始化流程；`GET /api/setup/status` 响应新增 `username` 字段（`setup_required` 恒为 false），`POST /api/setup` 仅作旧版兼容并返回 403。
- `POST /api/login` 校验 `{username, password}`（`username` 省略时默认 `MOOK_USERNAME`）；`GET /api/me` 返回 `MOOK_USERNAME` 配置的用户名。
- 已有数据库：保留原密码哈希、会话与其他数据，仅将管理员用户名同步为 `MOOK_USERNAME`（重启生效）；`MOOK_PASSWORD` 不覆盖已有账号密码。
