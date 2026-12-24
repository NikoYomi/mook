# dsh-mook-skill —— Mook Agent 插件

让 **DeepSeek Harness** 的 Agent 接管你的 [Mook](https://github.com/NikoYomi/mook) ——
管理托管服务器、在服务器上执行命令、读写文件、编辑常用命令库。

**装一个插件就全都有了**：14 个 `mook_*` 工具、`mook` 技能、设置页，全部由同一个包提供。
不再需要单独装 MCP server、也不需要把技能拷到技能根。

## 前置：Mook ≥ v0.5.2（推荐） / DSH ≥ 0.1.5 / Node ≥ 20

- Mook v0.5.2 起支持**自动发现 + 浏览器一键授权**，安装插件后无需手动创建/复制密钥。
- 旧版 Mook（≥ v0.4.0）仍可使用，但需要在设置页「高级设置」里手动填写地址与 API 密钥。

## 装好即用

```bash
dsh plugin --profile web add @yoursc/dsh-mook-skill
```

然后**重启 `dsh web`**。之后：

1. 插件自动探测本机的 Mook（`http://127.0.0.1:5866` 等，也可通过 `MOOK_URL` 环境变量指定）。
2. 打开 **设置 → Mook**，点击 **「打开 Mook 授权」**。
3. 在 Mook 网页端（已登录管理员）确认权限与**密钥有效期**（7 天 / 30 天 / 90 天 / 1 年 / 永不过期），点击「允许接入」。
4. 插件自动领取密钥并存入 dsh 凭据库，工具立即可用。

> 不填地址、不建密钥、不复制粘贴；用户只需要在 Mook 授权页点一次「允许」。

## 设置页里有什么

**设置 → Mook** 只有一张主卡 + 折叠的「高级设置」：

| 区域 | 作用 |
| --- | --- |
| **主卡** | 连接状态（已连接 / 等待授权 / 未检测到 Mook）、Mook 地址、密钥名称与有效期、**三档权限模式** |
| **授权面板** | 未连接时显示「打开 Mook 授权 / 重新生成 / 取消」与验证链接 |
| **高级设置** | 手动 Mook 地址、手动 API 密钥、按组工具开关（只读 / 写入 / 执行 / 危险）、清除全部数据 |

### 三档权限模式

| 模式 | 默认启用的工具组 | 请求的密钥权限（scope） |
| --- | --- | --- |
| **只读**（默认） | 只读 | `servers:read`、`commands:read` |
| **可操作** | 只读 + 写入 + 执行 | 再加 `servers:write`、`servers:exec`、`commands:write` |
| **完全控制** | 全部（含危险：删除） | 同「可操作」（删除仍要求 `confirm=true`） |

- 切换模式会即时生效；若当前密钥权限不足（例如从「只读」切到「可操作」），插件会自动重新发起一次授权，在 Mook 里点「允许」即可。手动填写的密钥也会通过 `GET /api/agent/me` 同步真实权限范围与有效期（Mook ≥ v0.5.2）。
- **权限模式是工具上限**：高级设置里的按组开关只能在当前模式允许的分组内进一步关闭工具，不能绕过只读模式；再次切换模式会重置这些自定义开关。

## 工具一览（14 个）

| 分组 | 工具 |
| --- | --- |
| 只读 | `mook_list_servers`、`mook_get_server`、`mook_list_commands` |
| 写入 | `mook_add_server`、`mook_update_server`、`mook_save_command`、`mook_update_command`、`mook_mark_command_used` |
| 执行 | `mook_exec_command`、`mook_list_files`、`mook_read_file`、`mook_write_file` |
| 危险 | `mook_remove_server`、`mook_delete_command`（需 `confirm=true`） |

## 权限对照

| 权限 | 覆盖的工具 |
| --- | --- |
| `servers:read` | `mook_list_servers`、`mook_get_server` |
| `servers:write` | `mook_add_server`、`mook_update_server`、`mook_remove_server` |
| `servers:exec` | `mook_exec_command`、`mook_list_files`、`mook_read_file`、`mook_write_file` |
| `commands:read` | `mook_list_commands`、`mook_mark_command_used` |
| `commands:write` | `mook_save_command`、`mook_update_command`、`mook_delete_command` |

权限不足返回 403，**权限不可追加**，只能撤销后带新权限重建密钥（插件切换权限模式时会自动重新授权）。

## 安全

- **`servers:exec` 就是远程 shell**：Agent 能执行 `rm -rf /`。只给信任的 Agent；不需要时把权限模式调回「只读」。
- **密钥有效期**：授权页默认 30 天，可按需选 7 / 90 / 365 天或永不过期；到期后自动失效。
- **随时撤销**：Mook「设置 → 访问密钥」里可撤销/删除由插件创建的密钥（名称默认为 `DeepSeek Harness`）。
- Mook 后端记录 Agent 的审计日志（`/audit`），但访问日志不记命令内容与文件路径。
- 密钥只存 dsh 凭据库（`MOOK_API_KEY`），设置页永不回显。

## 卸载前请先清除数据

**DSH 卸载插件时只删程序文件，插件自己写的数据不会跟着走。** 想卸载得干净，先在设置页
**设置 → Mook → 高级设置 → 清除全部数据** 点一下（两段式确认）。

本插件只往两处写数据，都很小：

| 位置 | 内容 |
| --- | --- |
| `$DSH_HOME/storages/mook/config.json` | Mook 地址（手动时）、权限模式、工具覆盖、密钥元信息 |
| dsh 凭据库的 `MOOK_API_KEY` | API 密钥，与其它凭据加密共存于同一个 `.credentials.yaml` |

> 为什么不自动清？cordis 在插件 dispose 时广播的 `internal/plugin` 事件，
> **「禁用插件」和「卸载插件」走的是同一条路径**，插件无法区分。自动删会在用户只是
> 临时禁用一下时把密钥删掉，所以改成显式按钮。

**技能不用手动删**：1.0.0 起技能随插件注册（`ctx.skills.register`），不落地到
`$DSH_HOME/skills`，卸载插件即消失。

## 从 1.1.1 升级

1.1.2 适配 DSH 0.4.0-alpha.1：

- **设置页导航图标**：改用 DSH 官方 `settings.section.icon` 槽位注册，修复在 DSH 0.4.0-alpha.1 中导航栏 Mook 图标回退为默认齿轮的问题；不支持该槽位的旧版外壳仍保留 DOM 补丁兜底。
- **DSH 0.4 兼容性验证**：已在 DSH 0.4.0-alpha.1 实测——14 个 `mook_*` 工具（按权限模式动态注册）、`mook` 技能、设置页与 `/mook/api/*` 路由均正常加载；未使用 0.4 移除或改签的 Cordis / Agent 接口。

## 从 1.1.0 升级

1.1.1 修复了实测反馈中的几个问题：

- **内嵌技能加载失败**：技能定义补上 DSH 校验要求的 `source: "runtime"` 与 `provider: "dsh-mook"`，`skill("mook")` 不再报 `source must be a string`。
- **只读模式失效**：权限模式现在是工具上限，旧版逐工具 / 组开关不能再绕过只读模式；1.0.0 留下、没有 `mode` 字段的配置会按旧开关推导出最接近的模式，不会被静默降级。
- **手动密钥的权限识别**：支持 Mook 新增的 `GET /api/agent/me`（Mook ≥ v0.5.2），手动填写的密钥会自动同步真实名称、权限范围与有效期；切换权限模式时能正确判断是否需要重新授权。
- **重新授权提示**：切换模式需要更高权限时，即使当前已有旧密钥，设置页也会直接显示授权面板。
- **测试连接**：不再返回恒为 `false` 的 `servers[].online` 字段。

## 从 1.0.0 升级

- 设置页简化为「主卡 + 高级设置」；原有手动填写的地址与密钥继续有效（地址为默认 `http://127.0.0.1:5866` 时自动改为自动检测）。
- 新增权限模式 `mode`（默认 `read`）。权限模式是工具上限，旧版逐工具开关只在模式允许的分组内生效；配置里没有 `mode` 时会按旧开关推导模式（只读 / 可操作 / 完全控制）。
- 新增自动发现与浏览器配对授权；旧版 Mook 不支持配对时会自动回退到手动密钥。

## 从 0.x 升级

1.0.0 是破坏性变更，从旧版升级时要注意：

| 变更 | 影响 |
| --- | --- |
| 工具名加前缀 | `mcp__mook__list_servers` → `mook_list_servers`（其余同理） |
| 删除 MCP server | `mcp/` 目录整个移除，**不再需要** `@deepseek-ai/dsh-mcp-client` 实例 |
| 删除 `install.sh` | 技能改为随插件注册，`$DSH_HOME/skills/mook/` 里 **0.x 拷贝的旧副本要手动 `rm -rf`**，否则它会盖住插件内置的技能 |
| 写入/执行类默认关闭 | 升级后要先去设置页打开，否则 Agent 只有只读工具 |
| 删除操作要 `confirm=true` | `mook_remove_server`、`mook_delete_command` 现在必须显式确认 |

升级前请先把 profile `cordis.patch.yml` 里旧的 `id: mook` + `@deepseek-ai/dsh-mcp-client`
那一段**删掉**，否则会同时出现两套 Mook 工具。

## 目录结构

```text
dsh-mook-skill/
├── README.md                       # 本文件
├── manifest.json                   # 插件元数据
├── package.json                    # DSH 插件包定义（宿主半场 + Web 客户端）
├── cordis.patch.yml                # 装机时把插件挂进 profile
├── locale/
│   ├── en.json                     # 插件显示名与简介（英文）
│   └── zh.json                     # 插件显示名与简介（中文）
├── lib/
│   ├── index.js                    # 宿主半场：自动发现、配对、配置、凭据、工具/技能注册、路由
│   ├── tools.js                    # 14 个 mook_* 工具定义
│   └── client.js                   # 客户端半场：设置 → Mook 面板
├── test/
│   └── harness.mjs                 # 自测：工具形状、模式开关、技能解析（npm test）
├── LICENSE                         # MIT
└── skills/
    └── mook/
        ├── SKILL.md                # 技能入口（打包内嵌，注册成 runtime 技能）
        └── reference/
            ├── setup.md            # 安装与授权流程
            ├── api.md              # 全部接口字段参考
            └── troubleshooting.md  # 排错手册
```

## 排错

| 现象 | 处理 |
| --- | --- |
| 工具列表里没有 `mook_*` | 重启 `dsh web`；然后去设置页确认权限模式或工具组开关 |
| 只有三个只读工具 | 正常，默认「只读」模式；在设置页切到「可操作」或「完全控制」 |
| 设置页里没有 Mook 这一项 | 重启 `dsh web`；确认插件在 `dsh.profile.bundles` 里 |
| 显示「未检测到 Mook」 | 确认 Mook 正在运行；跨机器部署请在「高级设置」手动填写 Mook 地址后点「重新检测」 |
| 显示「等待授权」很久 | 点击「打开 Mook 授权」完成确认；5 分钟内未确认会过期，可点「重新生成」 |
| 切换权限模式后要求重新授权 | 正常：需要更高的密钥权限，去 Mook 授权页点一次「允许」即可 |
| 401 `API 密钥无效` | 密钥被撤销/失效，点「重新发起授权」 |
| 403 `密钥缺少权限：X` | 切到更高的权限模式并完成授权 |
| 404 / `没有返回 JSON` | 飞牛套件版地址少了 `/app/mook` 前缀（自动检测失败时在高级设置手动填写） |
| 改连不上的服务器要等约 10 秒 | 正常——GET 会触发实时状态采集，SSH 超时 10 秒 |
| 设置里的插件名显示成 `@yoursc/dsh-mook-skill` | 重启 `dsh web`；名字来自 `locale/*.json` 的 `meta.title` |

完整排错见 [`skills/mook/reference/troubleshooting.md`](skills/mook/reference/troubleshooting.md)。

## 开发

```bash
npm test       # 自测：工具形状、模式开关、技能解析、配置读写（24 项）
npm run check  # 三个 lib 文件的语法检查
```

自测不需要真实 DSH 宿主：`test/harness.mjs` 用假 ctx 驱动插件真身，
并临时指向空的 `DSH_HOME`，不会碰你的真实配置。

## 许可

MIT，与 Mook 项目一致。
