# 安装与配置

本插件为 **DeepSeek Harness（DSH）** 验证与支持。**装一个插件就够了** —— 它同时提供：

| 部分 | 作用 | 装法 |
| --- | --- | --- |
| **14 个工具** | Agent 直接调用 Mook 接口，不用手拼 curl | 自动（`ctx.tools.register`） |
| **技能（Skill）** | 教 Agent 怎么用：权限、陷阱、安全红线 | 自动（`ctx.skills.register`，读包内 `SKILL.md`） |
| **设置页** | 自动发现、一键授权、权限模式 | 自动（`/mook/api/*`） |

**先决条件**：Mook ≥ v0.5.2（推荐，支持自动发现与配对授权；旧版 ≥ v0.4.0 只能手动填密钥）；DSH ≥ 0.1.5；Node.js ≥ 20（DSH 自带）。

---

## 第 1 步：装插件

```bash
dsh plugin --profile web add @yoursc/dsh-mook-skill
```

从源码目录装也行：

```bash
dsh plugin --profile web add /绝对路径/dsh-mook-skill
```

然后**重启 `dsh web`**（插件在 profile 组合树装载时注册，新增插件必须重启一次）。

> **不需要**手动编辑 profile 的 `cordis.patch.yml`：`dsh plugin add` 会把包加进
> `dsh.profile.bundles`，包自带的 `cordis.patch.yml` 负责挂载插件。

---

## 第 2 步：在 Mook 中确认授权（无需建密钥）

打开 DSH 的 **设置 → Mook**。插件启动后会自动探测 Mook：

1. 依次尝试环境变量 `MOOK_URL`、`http://127.0.0.1:5866`、`http://localhost:5866`、`http://host.docker.internal:5866`
2. 找到后主卡显示 **「等待授权」** 与一个验证链接
3. 点击 **「打开 Mook 授权」**（会在浏览器打开 `http://<mook>/pair?code=XXXX-XXXX`）
   - 如果尚未登录 Mook，会先跳到登录页，登录后自动回到授权页
4. 在授权页确认：
   - **密钥名称**（默认 `DeepSeek Harness`）
   - **授予权限**（按插件所选权限模式预选，可调整）
   - **密钥有效期**：7 天 / 30 天（默认）/ 90 天 / 1 年 / 永不过期
5. 点击 **「允许接入」** —— Mook 自动创建访问密钥，插件领取后存入 dsh 凭据库，工具立即可用

授权请求 5 分钟内有效；过期后在设置页点「重新发起授权」即可。

> ⚠️ 授权页的权限可以调整：`servers:exec` 等于把远程 shell 交出去，只在你确实需要时勾选。

### 跨机器 / 反向代理部署

插件默认只探测本机地址。如果 Mook 在另一台机器或走了反向代理：

1. 在 **设置 → Mook → 高级设置 → Mook 地址** 填写地址并保存（例如 `http://192.168.1.199:5866`）
2. 飞牛套件版（应用中心安装）地址要带 `/app/mook` 前缀：`http://<飞牛IP>:<端口>/app/mook`
3. 保存后点「重新检测」，再按上面的步骤在 Mook 授权页点「允许接入」

### 权限模式

| 模式 | 默认启用的工具组 | 请求的密钥权限（scope） |
| --- | --- | --- |
| **只读**（默认） | 只读 | `servers:read`、`commands:read` |
| **可操作** | 只读 + 写入 + 执行 | 再加 `servers:write`、`servers:exec`、`commands:write` |
| **完全控制** | 全部（含危险：删除） | 同「可操作」（删除仍要求 `confirm=true`） |

切换模式即时生效；若当前密钥权限不足，插件会自动重新发起授权，去 Mook 点一次「允许」即可。手动填写的密钥会通过 `GET /api/agent/me` 同步真实权限与有效期（Mook ≥ v0.5.2）。

---

## 旧版 Mook（< v0.5.2）或手动方式

在 **设置 → Mook → 高级设置 → 手动 API 密钥** 里：

1. 在 Mook 网页端 **设置 → 访问密钥 → 新建密钥**，勾选权限与有效期，复制 `mk_` 开头的密钥
2. 粘贴到「手动 API 密钥」输入框，点「保存密钥」（密钥存 dsh 凭据库 `MOOK_API_KEY`，页面永不回显）
3. 若密钥来自环境变量 `MOOK_API_KEY`，输入框会置灰（只读来源）

高级设置里还有按组工具开关（只读 / 写入 / 执行 / 危险）。权限模式是工具上限：开关只能在当前模式允许的分组内进一步关闭工具，不能绕过只读模式。

---

## 第 3 步：验证

- 在 DSH 里说「列出 Mook 里有哪些服务器」→ Agent 应调用 `mook_list_servers`。
- 只看到 3 个只读工具：正常，默认「只读」模式；在设置页切到「可操作」或「完全控制」。
- 看不到 `mook_*` 工具：重启 `dsh web`；确认插件在 `dsh.profile.bundles` 里；检查权限模式。
- 技能没生效：检查 `$DSH_HOME/skills/mook/` 是否有 0.x 时代 `install.sh` 拷贝的旧副本（会盖住内置技能），有就删掉。

---

## 工具分组

| 分组 | 只读 | 可操作 | 完全控制 | 工具 |
| --- | --- | --- | --- | --- |
| 只读 | 开 | 开 | 开 | `mook_list_servers`、`mook_get_server`、`mook_list_commands` |
| 写入 | 关 | 开 | 开 | `mook_add_server`、`mook_update_server`、`mook_save_command`、`mook_update_command`、`mook_mark_command_used` |
| 执行 | 关 | 开 | 开 | `mook_exec_command`、`mook_list_files`、`mook_read_file`、`mook_write_file` |
| 危险 | 关 | 关 | 开 | `mook_remove_server`、`mook_delete_command`（必须 `confirm=true`） |

---

## 常见问题

- **显示「未检测到 Mook」**：确认 Mook 正在运行；跨机器部署在高级设置里填写地址后点「重新检测」。
- **显示「当前 Mook 版本不支持自动接入」**：升级 Mook 到 v0.5.2+，或在高级设置手动填写密钥。
- **同时出现两套 Mook 工具**：profile `cordis.patch.yml` 里还留着 0.x 的 `@deepseek-ai/dsh-mcp-client`，删掉并重启。
- **401 `API 密钥无效`**：密钥失效或被撤销，在设置页点「重新发起授权」。
- **403 `密钥缺少权限：X`**：切到更高的权限模式并完成授权。
- **想改权限 / 延期**：在 Mook 授权页重新授权，或到 Mook「设置 → 访问密钥」撤销旧密钥后重新发起。

---

## 卸载插件前

DSH 卸载插件时**只删程序文件**，插件自己写的数据不会跟着走。卸载前请在
**设置 → Mook → 高级设置 → 清除全部数据** 点一下（两段式确认，可重复点）。

清除范围：

| 位置 | 内容 |
| --- | --- |
| `$DSH_HOME/storages/mook/config.json` | Mook 地址（手动时）、权限模式、工具覆盖、密钥元信息 |
| dsh 凭据库的 `MOOK_API_KEY` | API 密钥，与其它凭据加密共存于同一个 `.credentials.yaml` |

**不会动**凭据库中的其它条目；技能随插件注册，卸载即消失（0.x 用 `install.sh` 拷过的旧副本需自行 `rm -rf`）。

插件**无法自动清理**：cordis 在插件 dispose 时广播 `internal/plugin` 事件，而「禁用插件」
与「卸载插件」走的是同一条路径，插件分不出来；自动删会在用户只是临时禁用一下时误删密钥。
