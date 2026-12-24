/**
 * dsh-mook-skill — Mook 集成：Web 客户端半场（设置页）。
 *
 * 1.1.0 起页面精简为一张主卡 + 折叠的「高级设置」：
 *   主卡：连接状态 / 一键授权（自动发现 Mook → 浏览器确认）/ 三档权限模式
 *   高级：手动地址、手动密钥、按组工具开关、清除全部数据
 *
 * 走 DSH 外壳的 `settings.section` 槽位。样式全部使用 DSH 主题 CSS 变量，
 * 跟随用户当前主题（明/暗/皮肤）。
 */

window.__ModuleLoader__.load({
  id: "@yoursc/dsh-mook-skill",
  factory: (require) => {
    const React = require("react");
    const e = React.createElement;

    const API_PREFIX = "mook/api";
    const API_TIMEOUT_MS = 15000;
    const SECTION_LABEL = "Mook";

    const NAV_ICON_VIEW_BOX = "0 0 24 24";
    const NAV_ICON_PATHS = [
      "M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z",
      "M7.5 9.5l2.5 2.5-2.5 2.5",
      "M13 14.5h4",
    ];

    // ── 样式 ────────────────────────────────────────────────────────────────

    const CSS = `
.dmk-wrap { display: flex; flex-direction: column; gap: 14px; }
.dmk-card {
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  padding: 14px 16px;
}
.dmk-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.dmk-card-title { font-weight: 600; color: var(--dsw-alias-label-primary); font-size: 14px; }
.dmk-card-desc { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 1.6; margin-bottom: 10px; }
.dmk-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.dmk-label { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dmk-input {
  width: 100%; box-sizing: border-box;
  padding: 7px 10px; font-size: 13px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
  font-family: inherit;
}
.dmk-input:focus { outline: none; border-color: var(--dsw-alias-state-business-primary); }
.dmk-input:disabled { opacity: .6; cursor: not-allowed; }
.dmk-mono { font-family: var(--dsw-font-markdown-code-block-small, ui-monospace, Menlo, Consolas, monospace); font-size: 12px; }
.dmk-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dmk-btn {
  padding: 6px 13px; font-size: 13px; border-radius: 7px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
  font-family: inherit; transition: background .12s;
}
.dmk-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid); }
.dmk-btn:disabled { opacity: .5; cursor: not-allowed; }
.dmk-btn-primary {
  background: var(--dsw-alias-state-business-primary);
  border-color: var(--dsw-alias-state-business-primary);
  color: #fff;
}
.dmk-btn-danger { color: var(--dsw-alias-state-error-primary); }
.dmk-btn-sm { padding: 3px 9px; font-size: 12px; border-radius: 6px; }
.dmk-badge {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 12px; padding: 2px 8px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
}
.dmk-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.dmk-badge-ok { color: var(--dsw-alias-state-success-primary); border-color: currentColor; }
.dmk-badge-warn { color: var(--dsw-alias-state-warn-primary); border-color: currentColor; }
.dmk-msg { font-size: 12px; line-height: 1.6; margin-top: 8px; }
.dmk-msg-ok { color: var(--dsw-alias-state-success-primary); }
.dmk-msg-err { color: var(--dsw-alias-state-error-primary); }
.dmk-msg-warn { color: var(--dsw-alias-state-warn-primary); }
.dmk-hint { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 1.6; }
.dmk-conn { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-bottom: 12px; }
.dmk-url { color: var(--dsw-alias-label-secondary); font-family: var(--dsw-font-markdown-code-block-small, monospace); font-size: 12px; word-break: break-all; }
.dmk-keymeta { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dmk-modes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 6px; }
.dmk-mode {
  text-align: left; cursor: pointer; font-family: inherit;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px;
  background: var(--dsw-alias-bg-base); padding: 9px 10px;
  transition: border-color .12s, background .12s;
}
.dmk-mode:hover:not(:disabled) { border-color: var(--dsw-alias-label-tertiary); }
.dmk-mode:disabled { opacity: .6; cursor: not-allowed; }
.dmk-mode-active {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-interactive-bg-hover-solid);
}
.dmk-mode-label { display: block; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dmk-mode-desc { display: block; margin-top: 3px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.dmk-pair {
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 9px; padding: 12px; margin-top: 10px;
  background: var(--dsw-alias-bg-base);
}
.dmk-pair-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); margin-bottom: 4px; }
.dmk-urlbox {
  display: flex; align-items: center; gap: 8px; margin: 8px 0;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px;
  padding: 6px 8px; background: var(--dsw-alias-bg-base);
}
.dmk-urlbox-text { flex: 1; min-width: 0; font-family: var(--dsw-font-markdown-code-block-small, monospace); font-size: 12px; color: var(--dsw-alias-label-primary); word-break: break-all; }
.dmk-adv { border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 10px; }
.dmk-adv > summary { cursor: pointer; font-size: 13px; color: var(--dsw-alias-label-secondary); user-select: none; }
.dmk-adv-body { display: flex; flex-direction: column; gap: 14px; margin-top: 12px; }
.dmk-adv-sec { border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; padding: 10px 12px; }
.dmk-adv-title { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); margin-bottom: 6px; }
.dmk-group-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dmk-group-row:last-child { border-bottom: none; }
.dmk-group-name { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dmk-group-hint { font-size: 11px; color: var(--dsw-alias-label-tertiary); margin-left: 6px; font-weight: 400; }
.dmk-tools { font-size: 11px; color: var(--dsw-alias-label-tertiary); margin-top: 2px; word-break: break-all; }
.dmk-switch {
  position: relative; flex: 0 0 auto; cursor: pointer;
  width: 34px; height: 20px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-border-l1);
  transition: background .12s, border-color .12s;
}
.dmk-switch-on {
  background: var(--dsw-alias-state-business-primary);
  border-color: var(--dsw-alias-state-business-primary);
}
.dmk-switch::after {
  content: ""; position: absolute; top: 2px; left: 2px;
  width: 14px; height: 14px; border-radius: 50%;
  background: #fff; transition: transform .12s;
}
.dmk-switch-on::after { transform: translateX(14px); }
`;

    function injectCss() {
      if (typeof document === "undefined") return;
      if (document.querySelector("style[data-dsh-mook]") !== null) return;
      const style = document.createElement("style");
      style.setAttribute("data-dsh-mook", "");
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    // ── 宿主 API ────────────────────────────────────────────────────────────

    async function api(method, body) {
      const response = await fetch(API_PREFIX + "/" + method, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(API_TIMEOUT_MS) : undefined,
      });
      let payload;
      const text = await response.text();
      try {
        payload = text === "" ? undefined : JSON.parse(text);
      } catch {
        throw new Error("宿主没有返回 JSON（HTTP " + response.status + "）");
      }
      if (payload === undefined || payload.ok !== true) {
        const message = payload && payload.error && payload.error.message ? payload.error.message : "未知错误";
        throw new Error(message);
      }
      return payload.value;
    }

    // ── 小工具 ──────────────────────────────────────────────────────────────

    function isDragSelectingInside(node) {
      if (typeof window === "undefined" || !window.getSelection) return false;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) return false;
      try {
        return selection.containsNode(node, true);
      } catch {
        return false;
      }
    }

    function Badge(props) {
      const cls = "dmk-badge" + (props.tone ? " dmk-badge-" + props.tone : "");
      return e("span", { className: cls }, e("span", { className: "dmk-dot" }), props.children);
    }

    function Message(props) {
      if (!props.text) return null;
      return e("div", { className: "dmk-msg dmk-msg-" + (props.tone || "ok") }, props.text);
    }

    function Switch(props) {
      return e("span", {
        className: "dmk-switch" + (props.on ? " dmk-switch-on" : ""),
        role: "switch",
        "aria-checked": props.on ? "true" : "false",
      });
    }

    function formatExpiry(iso) {
      if (!iso) return "永不过期";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime()) || d.getFullYear() <= 1970) return "永不过期";
      const pad = (n) => String(n).padStart(2, "0");
      return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    }

    // ── 主卡：连接状态 + 授权 + 权限模式 ────────────────────────────────────

    function MainCard(props) {
      const state = props.state;
      const [busy, setBusy] = React.useState(null);
      const [message, setMessage] = React.useState(null);
      const [copied, setCopied] = React.useState(false);
      const locked = busy !== null;

      const connected = state.key && state.key.configured === true;
      const pairing = state.pairing || {};
      const discovery = state.discovery || {};
      const key = state.key || {};
      const pairingPending = pairing.status === "pending";

      const run = async (label, fn) => {
        setBusy(label);
        setMessage(null);
        try {
          const next = await fn();
          if (next) props.onState(next);
        } catch (error) {
          setMessage({ tone: "err", text: error.message });
        } finally {
          setBusy(null);
        }
      };

      const changeMode = (mode) => {
        if (locked || mode === state.mode) return;
        void run("mode", () => api("updateConfig", { mode }));
      };

      const startPairing = () => run("pair", () => api("startPairing", {}));
      const refreshDiscovery = () => run("discover", () => api("refreshDiscovery", {}));
      const cancelPairing = () => run("cancel", () => api("cancelPairing", {}));

      const openVerify = () => {
        if (pairing.verifyUrl) window.open(pairing.verifyUrl, "_blank", "noopener,noreferrer");
      };

      const copyVerify = async () => {
        if (!pairing.verifyUrl) return;
        try {
          await navigator.clipboard.writeText(pairing.verifyUrl);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setMessage({ tone: "err", text: "复制失败，请手动选中复制" });
        }
      };

      let statusTone;
      let statusText;
      if (connected) {
        statusTone = pairingPending ? "warn" : "ok";
        statusText = pairingPending ? "等待重新授权" : "已连接";
      } else if (pairingPending) {
        statusTone = "warn";
        statusText = "等待授权";
      } else if (!discovery.checked) {
        statusText = "检测中…";
      } else if (!discovery.found) {
        statusTone = "warn";
        statusText = "未检测到 Mook";
      } else {
        statusTone = "warn";
        statusText = "未连接";
      }

      return e(
        "div",
        { className: "dmk-card" },
        e(
          "div",
          { className: "dmk-card-head" },
          e("span", { className: "dmk-card-title" }, "Mook"),
          e(Badge, { tone: statusTone }, statusText)
        ),

        connected
          ? e(
              "div",
              { className: "dmk-conn" },
              e("span", { className: "dmk-url" }, state.baseUrl || ""),
              e(
                "span",
                { className: "dmk-keymeta" },
                (key.name || "已配置密钥") +
                  (key.prefix ? " · " + key.prefix + "…" : "") +
                  " · " +
                  formatExpiry(key.expiresAt)
              )
            )
          : null,

        connected
          ? e(
              "div",
              null,
              e("div", { className: "dmk-label" }, "权限模式"),
              e(
                "div",
                { className: "dmk-modes" },
                (state.modes || []).map((m) =>
                  e(
                    "button",
                    {
                      key: m.key,
                      type: "button",
                      className: "dmk-mode" + (state.mode === m.key ? " dmk-mode-active" : ""),
                      disabled: locked,
                      "aria-pressed": state.mode === m.key ? "true" : "false",
                      onClick: () => changeMode(m.key),
                    },
                    e("span", { className: "dmk-mode-label" }, m.label),
                    e("span", { className: "dmk-mode-desc" }, m.description)
                  )
                )
              ),
              e(
                "div",
                { className: "dmk-hint", style: { marginTop: "8px" } },
                "切换权限模式会即时调整可用工具；若当前密钥权限不足，会自动引导在 Mook 中重新授权。"
              )
            )
          : null,

        pairingPending
          ? e(
              "div",
              { className: "dmk-pair" },
              e("div", { className: "dmk-pair-title" }, connected ? "需要在 Mook 中重新授权" : "请在 Mook 中确认接入"),
              e(
                "div",
                { className: "dmk-hint" },
                connected
                  ? "当前密钥的权限不足以支撑新的权限模式。点击下方按钮打开授权页，确认权限与密钥有效期后点击「允许接入」，完成后会自动替换密钥。"
                  : "已检测到 Mook（" +
                    (state.baseUrl || "") +
                    "）。点击下方按钮打开授权页，确认权限与密钥有效期后点击「允许接入」，插件会自动完成连接。"
              ),
              e(
                "div",
                { className: "dmk-urlbox" },
                e("span", { className: "dmk-urlbox-text" }, pairing.verifyUrl || ""),
                e("button", { type: "button", className: "dmk-btn dmk-btn-sm", onClick: copyVerify }, copied ? "已复制" : "复制")
              ),
              e(
                "div",
                { className: "dmk-row" },
                e("button", { type: "button", className: "dmk-btn dmk-btn-primary", disabled: locked, onClick: openVerify }, "打开 Mook 授权"),
                e("button", { type: "button", className: "dmk-btn", disabled: locked, onClick: startPairing }, busy === "pair" ? "生成中…" : "重新生成"),
                e("button", { type: "button", className: "dmk-btn", disabled: locked, onClick: cancelPairing }, "取消"),
                e("span", { className: "dmk-hint" }, "等待确认中…（授权页可选 7 天 / 30 天 / 90 天 / 1 年 / 永不过期）")
              )
            )
          : null,

        connected && pairing.status !== "pending" && (pairing.status === "denied" || pairing.status === "expired" || pairing.status === "error")
          ? e(
              "div",
              null,
              pairing.status === "denied"
                ? e(Message, { tone: "err", text: "已在 Mook 中拒绝本次授权，当前仍使用原密钥。" })
                : null,
              pairing.status === "expired"
                ? e(Message, { tone: "warn", text: pairing.error || "授权请求已过期，可重新发起授权。" })
                : null,
              pairing.status === "error"
                ? e(Message, { tone: "err", text: pairing.error || "发起授权失败" })
                : null,
              e(
                "div",
                { className: "dmk-row" },
                e(
                  "button",
                  { type: "button", className: "dmk-btn dmk-btn-sm", disabled: locked, onClick: startPairing },
                  busy === "pair" ? "生成中…" : "重新发起授权"
                ),
                e("button", { type: "button", className: "dmk-btn dmk-btn-sm", disabled: locked, onClick: cancelPairing }, "关闭")
              )
            )
          : null,

        !connected && pairing.status !== "pending"
          ? e(
              "div",
              null,
              pairing.status === "denied"
                ? e(Message, { tone: "err", text: "已在 Mook 中拒绝本次接入。可重新发起授权。" })
                : null,
              pairing.status === "expired"
                ? e(Message, { tone: "warn", text: pairing.error || "授权请求已过期，请重新发起。" })
                : null,
              pairing.status === "error" || pairing.status === "no-mook"
                ? e(Message, { tone: "err", text: pairing.error || "发起接入失败" })
                : null,
              pairing.status === "unsupported"
                ? e(Message, {
                    tone: "warn",
                    text: "当前 Mook 版本不支持自动接入，请在「高级设置」中手动填写 API 密钥（或将 Mook 升级到 v0.5.2 及以上）。",
                  })
                : null,
              discovery.checked && !discovery.found
                ? e(
                    "div",
                    { className: "dmk-hint", style: { marginBottom: "8px" } },
                    "未自动检测到 Mook。请确认 Mook 正在运行（默认 http://127.0.0.1:5866），或在「高级设置」中手动填写 Mook 地址。"
                  )
                : discovery.found && discovery.pairingSupported && !pairing.status
                ? e("div", { className: "dmk-hint", style: { marginBottom: "8px" } }, "已检测到 Mook，正在准备接入…")
                : null,
              e(
                "div",
                { className: "dmk-row" },
                discovery.found && discovery.pairingSupported
                  ? e(
                      "button",
                      { type: "button", className: "dmk-btn dmk-btn-primary", disabled: locked, onClick: startPairing },
                      busy === "pair" ? "生成中…" : pairing.status === "idle" ? "连接 Mook" : "重新发起授权"
                    )
                  : null,
                e(
                  "button",
                  { type: "button", className: "dmk-btn", disabled: locked, onClick: refreshDiscovery },
                  busy === "discover" ? "检测中…" : "重新检测"
                ),
                e("span", { className: "dmk-hint" }, "安装插件后无需额外配置，点击一次授权即可开始使用")
              )
            )
          : null,

        e(Message, message)
      );
    }

    // ── 高级设置（默认折叠）────────────────────────────────────────────────

    function Advanced(props) {
      const state = props.state;
      const [draftUrl, setDraftUrl] = React.useState(state.manualBaseUrl || state.baseUrl || "");
      const [draftKey, setDraftKey] = React.useState("");
      const [busy, setBusy] = React.useState(null);
      const [message, setMessage] = React.useState(null);
      const [confirmClearKey, setConfirmClearKey] = React.useState(false);
      const [confirmClearAll, setConfirmClearAll] = React.useState(false);

      React.useEffect(() => {
        setDraftUrl(state.manualBaseUrl || state.baseUrl || "");
      }, [state.manualBaseUrl, state.baseUrl]);

      const locked = busy !== null;
      const key = state.key || {};
      const readOnly = key.writable !== true && key.configured === true;
      const tools = Array.isArray(state.tools) ? state.tools : [];
      const allowedGroups = state.allowedGroups || null;
      const groupOrder = state.toolGroups || ["read", "write", "exec", "danger"];
      const groupMeta = {
        read: { label: "只读", hint: "查看服务器与常用命令" },
        write: { label: "写入", hint: "增改服务器与常用命令" },
        exec: { label: "执行", hint: "远程 shell 与读写文件" },
        danger: { label: "危险", hint: "删除操作，需 confirm=true" },
      };

      const run = async (label, fn) => {
        setBusy(label);
        setMessage(null);
        try {
          const next = await fn();
          if (next) props.onState(next);
        } catch (error) {
          setMessage({ tone: "err", text: error.message });
        } finally {
          setBusy(null);
        }
      };

      const saveUrl = () => run("url", () => api("updateConfig", { baseUrl: draftUrl.trim() }));
      const autoUrl = () => run("url", () => api("updateConfig", { baseUrl: "" }));
      const testUrl = () =>
        run("test", async () => {
          const result = await api("testConnection", { baseUrl: draftUrl.trim() });
          const names = (result.servers || []).map((s) => s.name).join("、");
          setMessage({
            tone: "ok",
            text: result.message + (names ? "：" + names : "") + "（地址 " + result.baseUrl + "）",
          });
          return null;
        });

      const saveKey = () => run("key", () => api("setKey", { key: draftKey.trim() }));
      const clearKey = () =>
        run("key", async () => {
          const next = await api("clearKey");
          setConfirmClearKey(false);
          return next;
        });

      const toggleGroup = (group, value) => {
        if (allowedGroups && allowedGroups[group] !== true) return;
        const nextTools = {};
        for (const tool of tools) {
          if (tool.group === group) nextTools[tool.name] = value;
        }
        void run("tools", () => api("updateConfig", { tools: nextTools }));
      };

      const clearAll = () =>
        run("clear", async () => {
          const next = await api("clearAll");
          setConfirmClearAll(false);
          return next;
        });

      return e(
        "details",
        { className: "dmk-adv" },
        e("summary", null, "高级设置（手动地址 / 手动密钥 / 工具开关 / 清除数据）"),
        e(
          "div",
          { className: "dmk-adv-body" },

          // 地址
          e(
            "div",
            { className: "dmk-adv-sec" },
            e("div", { className: "dmk-adv-title" }, "Mook 地址"),
            e("div", { className: "dmk-hint", style: { marginBottom: "6px" } },
              state.manualBaseUrl
                ? "当前使用手动填写的地址。清空后保存可恢复自动检测。"
                : "当前为自动检测（默认 http://127.0.0.1:5866）。跨机器部署时可在此手动填写。"
            ),
            e("input", {
              className: "dmk-input dmk-mono",
              value: draftUrl,
              disabled: locked,
              placeholder: state.defaultBaseUrl,
              spellCheck: false,
              onChange: (event) => setDraftUrl(event.target.value),
            }),
            e(
              "div",
              { className: "dmk-row", style: { marginTop: "8px" } },
              e("button", { type: "button", className: "dmk-btn dmk-btn-primary", disabled: locked, onClick: saveUrl }, busy === "url" ? "保存中…" : "保存地址"),
              e("button", { type: "button", className: "dmk-btn", disabled: locked, onClick: autoUrl }, "恢复自动检测"),
              e("button", { type: "button", className: "dmk-btn", disabled: locked || draftUrl.trim() === "", onClick: testUrl }, busy === "test" ? "测试中…" : "测试连接")
            )
          ),

          // 手动密钥
          e(
            "div",
            { className: "dmk-adv-sec" },
            e("div", { className: "dmk-adv-title" }, "手动 API 密钥"),
            e("div", { className: "dmk-hint", style: { marginBottom: "6px" } },
              "在 Mook「设置 → 访问密钥」创建后粘贴到此处（仅在不支持自动接入时使用）。密钥存入 dsh 凭据库，页面不回显。"
            ),
            readOnly
              ? e("div", { className: "dmk-msg dmk-msg-warn" }, "当前密钥来自只读来源（环境变量或部署配置），页面无法覆盖。")
              : null,
            e("input", {
              className: "dmk-input dmk-mono",
              type: "password",
              value: draftKey,
              disabled: locked || readOnly,
              placeholder: key.configured ? "替换密钥（" + (key.hint || "已配置") + "）" : "mk_…",
              spellCheck: false,
              autoComplete: "off",
              onChange: (event) => setDraftKey(event.target.value),
            }),
            e(
              "div",
              { className: "dmk-row", style: { marginTop: "8px" } },
              e(
                "button",
                { type: "button", className: "dmk-btn dmk-btn-primary", disabled: locked || readOnly || draftKey.trim() === "", onClick: saveKey },
                busy === "key" ? "保存中…" : "保存密钥"
              ),
              key.configured && key.writable === true
                ? confirmClearKey
                  ? e(
                      React.Fragment,
                      null,
                      e("button", { type: "button", className: "dmk-btn dmk-btn-danger", disabled: locked, onClick: clearKey }, busy === "key" ? "清除中…" : "确认清除"),
                      e("button", { type: "button", className: "dmk-btn", disabled: locked, onClick: () => setConfirmClearKey(false) }, "取消")
                    )
                  : e("button", { type: "button", className: "dmk-btn dmk-btn-danger", disabled: locked, onClick: () => setConfirmClearKey(true) }, "清除密钥")
                : null
            )
          ),

          // 工具开关（按组）
          e(
            "div",
            { className: "dmk-adv-sec" },
            e("div", { className: "dmk-adv-title" }, "工具开关（高级，按组）"),
            e("div", { className: "dmk-hint", style: { marginBottom: "6px" } },
              "权限模式是工具上限；这里可在当前模式允许的范围内单独关闭工具。切换权限模式会重置这些自定义开关。"
            ),
            groupOrder.map((group) => {
              const members = tools.filter((tool) => tool.group === group);
              if (members.length === 0) return null;
              const allOn = members.every((tool) => tool.enabled === true);
              const groupAllowed = !allowedGroups || allowedGroups[group] === true;
              const meta = groupMeta[group] || { label: group, hint: "" };
              return e(
                "div",
                { className: "dmk-group-row", key: group },
                e(
                  "div",
                  { style: { minWidth: 0 } },
                  e("div", null,
                    e("span", { className: "dmk-group-name" }, meta.label),
                    e("span", { className: "dmk-group-hint" }, groupAllowed ? meta.hint : meta.hint + " · 当前权限模式不可用")
                  ),
                  e("div", { className: "dmk-tools" }, members.map((tool) => tool.name).join(" · "))
                ),
                e(
                  "button",
                  {
                    type: "button",
                    className: "dmk-switch" + (allOn ? " dmk-switch-on" : ""),
                    role: "switch",
                    "aria-checked": allOn ? "true" : "false",
                    "aria-label": meta.label + "工具组",
                    disabled: locked || !groupAllowed,
                    onClick: () => toggleGroup(group, !allOn),
                  }
                )
              );
            })
          ),

          // 清除全部数据
          e(
            "div",
            { className: "dmk-adv-sec" },
            e("div", { className: "dmk-adv-title" }, "清除全部数据"),
            e("div", { className: "dmk-hint", style: { marginBottom: "6px" } },
              "卸载插件前使用：清掉地址配置（storages/mook/config.json）与凭据库里的 MOOK_API_KEY。"
            ),
            confirmClearAll
              ? e(
                  React.Fragment,
                  null,
                  e("button", { type: "button", className: "dmk-btn dmk-btn-danger", disabled: locked, onClick: clearAll }, busy === "clear" ? "清除中…" : "确认全部清除"),
                  " ",
                  e("button", { type: "button", className: "dmk-btn", disabled: locked, onClick: () => setConfirmClearAll(false) }, "取消")
                )
              : e("button", { type: "button", className: "dmk-btn dmk-btn-danger", disabled: locked, onClick: () => setConfirmClearAll(true) }, "清除全部数据")
          ),

          e(Message, message)
        )
      );
    }

    // ── 面板 ────────────────────────────────────────────────────────────────

    function MookSection() {
      const [state, setState] = React.useState(null);
      const [error, setError] = React.useState(null);
      const [tick, setTick] = React.useState(0);

      React.useEffect(() => {
        let alive = true;
        let timer = null;
        const load = async () => {
          try {
            const next = await api("getState");
            if (!alive) return;
            setState(next);
            setError(null);
            const p = next?.pairing?.status;
            const pending = p === "pending" || p === "idle" || (!next?.key?.configured && next?.discovery?.found && next?.discovery?.pairingSupported);
            if (pending) timer = setTimeout(load, 2500);
          } catch (err) {
            if (!alive) return;
            setError(err.message);
            timer = setTimeout(load, 5000);
          }
        };
        load();
        return () => {
          alive = false;
          if (timer) clearTimeout(timer);
        };
      }, [tick]);

      if (error && !state) {
        return e("div", { className: "dmk-wrap" }, e("div", { className: "dmk-msg dmk-msg-err" }, "读取插件状态失败：" + error));
      }
      if (!state) return e("div", { className: "dmk-wrap" }, e("div", { className: "dmk-hint" }, "加载中…"));

      return e(
        "div",
        { className: "dmk-wrap" },
        e(MainCard, { state: state, onState: setState }),
        e(Advanced, { state: state, onState: setState }),
        e("div", { className: "dmk-hint" }, "Mook 插件 1.1.2 · 工具 " + (state.toolCount || 14) + " 个 · 设置保存后即时生效")
      );
    }

    // ── 导航图标 ────────────────────────────────────────────────────────────
    // 优先通过 DSH 官方 settings.section.icon 槽位注册（DSH 0.4+ 的导航按钮结构变化，
    // 旧版 DOM 补丁在 0.4 下不再生效）；下面的 patchNavCell / watchNavIcon 保留为
    // 不支持该槽位的旧版外壳的兜底。

    function MookNavIcon(props) {
      const size = props && typeof props.size === "number" ? props.size : 16;
      const children = NAV_ICON_PATHS.map((d) => e("path", { key: d, d: d }));
      return e(
        "svg",
        {
          xmlns: "http://www.w3.org/2000/svg",
          viewBox: NAV_ICON_VIEW_BOX,
          width: size,
          height: size,
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.6,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          "data-dsh-mook-icon": "1",
        },
        ...children
      );
    }

    function patchNavCell(cell) {
      const svg = cell.querySelector("svg");
      if (!svg) return false;
      if (svg.getAttribute("data-dsh-mook-icon") === "1") return true;
      const next = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      next.setAttribute("viewBox", NAV_ICON_VIEW_BOX);
      next.setAttribute("data-dsh-mook-icon", "1");
      next.setAttribute("class", svg.getAttribute("class") || "");
      next.setAttribute("width", svg.getAttribute("width") || "16");
      next.setAttribute("height", svg.getAttribute("height") || "16");
      next.setAttribute("fill", "none");
      next.setAttribute("stroke", "currentColor");
      next.setAttribute("stroke-width", "1.6");
      next.setAttribute("stroke-linecap", "round");
      next.setAttribute("stroke-linejoin", "round");
      for (const d of NAV_ICON_PATHS) {
        const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
        p.setAttribute("d", d);
        next.appendChild(p);
      }
      svg.replaceWith(next);
      return true;
    }

    function watchNavIcon(documentObject) {
      if (!documentObject || !documentObject.body) return () => {};
      let scheduled = false;
      const scan = () => {
        scheduled = false;
        const cells = documentObject.querySelectorAll("nav button");
        for (const cell of cells) {
          if (!cell.textContent || cell.textContent.trim() !== SECTION_LABEL) continue;
          patchNavCell(cell);
          return;
        }
      };
      const schedule = () => {
        if (scheduled) return;
        scheduled = true;
        if (typeof requestAnimationFrame === "function") requestAnimationFrame(scan);
        else setTimeout(scan, 16);
      };
      scan();
      const observer = new MutationObserver(schedule);
      observer.observe(documentObject.body, { childList: true, subtree: true });
      return () => observer.disconnect();
    }

    // ── 注册 ────────────────────────────────────────────────────────────────

    const inject = ["slots"];

    function apply(ctx) {
      injectCss();
      const slots = ctx.slots ?? (typeof ctx.get === "function" ? ctx.get("slots") : undefined);
      if (slots === undefined) return;
      slots.inject("settings.section", () =>
        slots.register({ name: "settings.section", id: "mook", order: 41, label: SECTION_LABEL }, MookSection)
      );
      try {
        slots.inject("settings.section.icon", () =>
          slots.register({ name: "settings.section.icon", id: "mook", order: 41, label: SECTION_LABEL }, MookNavIcon)
        );
      } catch {
        /* 旧版外壳没有 settings.section.icon 槽位时，退回下面的 DOM 补丁 */
      }
      const documentObject = typeof document === "undefined" ? undefined : document;
      if (typeof ctx.effect === "function") ctx.effect(() => watchNavIcon(documentObject), "dsh-mook-skill: 设置面板导航图标");
      else watchNavIcon(documentObject);
    }

    const module2 = { exports: {} };
    const exports2 = module2.exports;
    exports2.inject = inject;
    exports2.apply = apply;
    exports2.internals = { SECTION_LABEL, NAV_ICON_VIEW_BOX, NAV_ICON_PATHS, MookNavIcon, patchNavCell, watchNavIcon, api };
    return module2.exports;
  },
});
