import { useEffect, useRef, useState } from 'react'
import { Terminal } from 'xterm'
import { FitAddon } from 'xterm-addon-fit'
import { withBase } from '../api/base'
import { BracesIcon, CheckIcon, CopyIcon, LayersIcon, RefreshIcon } from '../components/icons'
import { useI18n } from '../utils/i18n'
import { copyText } from '../utils/clipboard'
import { useSettings, resolveTheme, type ColorMode, type ThemeId } from '../store/settings'
import { BACKGROUNDS, bgStyle, CYCLE_ORDER, XTERM_BG_TRANSPARENT } from './backgrounds'

// 错误/下载相关关键词 → 行文字标红
const ERR_RE =
  /\b(error|failed|failure|fatal|denied|refused|exception|panic|killed|not found|no such file|no such directory|unable to|cannot|could not|command not found|permission denied|syntax error|unrecognized|segmentation fault|traceback)\b|\b(错误|失败|拒绝|无法|无效|找不到|不存在|超时|异常|无权限|权限被拒绝)\b/i
// 形如 user@host ... $ / # 的提示符行 → 标绿（允许命令与尾部空格）
const PROMPT_RE = /^[^\n]*@[^\n]*[\$#>%][^\n]*$/
// 清除终端中的 ANSI 转义（CSI / OSC / 字符集），用于纯文本匹配
const stripAnsi = (s: string) =>
  s
    .replace(/\x1b\][^\x07]*(\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    .replace(/\x1b[()][0-9A-Za-z]/g, '')

// 行首的回车 / ANSI 控制序列（如 \r \x1b[0m \x1b[J），在其后插入颜色以绕过 reset
const ANSI_LEAD_RE = /^(\r\n?|\x1b\[[0-9;?]*[A-Za-z])*/

const isPrintable = (c: string) => /[\x20-\x7e]/.test(c)

// 终端交互色跟随当前主题（光标 / ANSI 绿 / 选区），主题切换时同步更新
const TERMINAL_ACCENTS: Record<string, { accent: string; bright: string }> = {
  'native-light': { accent: '#15803d', bright: '#166534' },
  'native-dark': { accent: '#10b981', bright: '#34d399' },
  'claude-light': { accent: '#c96442', bright: '#a9482a' },
  'claude-dark': { accent: '#d97757', bright: '#e89679' },
  'gpt-light': { accent: '#10a37f', bright: '#0e8f6f' },
  'gpt-dark': { accent: '#10a37f', bright: '#3ddc97' },
  'deepseek-light': { accent: '#4d6bfe', bright: '#3964fe' },
  'deepseek-dark': { accent: '#6799fe', bright: '#8aadff' },
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '').trim()
  const n = h.length === 6 ? parseInt(h, 16) : NaN
  if (Number.isNaN(n)) return `rgba(16, 185, 129, ${alpha})`
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

function terminalAccent(theme: ThemeId, colorMode: ColorMode): { accent: string; bright: string } {
  return TERMINAL_ACCENTS[resolveTheme(theme, colorMode)] ?? TERMINAL_ACCENTS['native-dark']
}

// 终端前景色跟随各主题的文字色；背景透明，透出主题背景 + 可选纹路
const TERMINAL_INK: Record<string, string> = {
  'native-light': '#16181d',
  'native-dark': '#eef2f7',
  'claude-light': '#1f1e1d',
  'claude-dark': '#f5f4ef',
  'gpt-light': '#0d0d0d',
  'gpt-dark': '#ececec',
  'deepseek-light': '#0f1115',
  'deepseek-dark': '#ededf0',
}

const ANSI_DARK = {
  black: '#1e293b',
  red: '#f87171',
  yellow: '#fbbf24',
  blue: '#60a5fa',
  magenta: '#c084fc',
  cyan: '#22d3ee',
  white: '#e2e8f0',
  brightBlack: '#64748b',
  brightRed: '#fca5a5',
  brightYellow: '#fcd34d',
  brightBlue: '#93c5fd',
  brightMagenta: '#d8b4fe',
  brightCyan: '#67e8f9',
  brightWhite: '#f8fafc',
}

const ANSI_LIGHT = {
  black: '#0f172a',
  red: '#b91c1c',
  yellow: '#a16207',
  blue: '#1d4ed8',
  magenta: '#7e22ce',
  cyan: '#0e7490',
  white: '#94a3b8',
  brightBlack: '#64748b',
  brightRed: '#dc2626',
  brightYellow: '#ca8a04',
  brightBlue: '#2563eb',
  brightMagenta: '#9333ea',
  brightCyan: '#0891b2',
  brightWhite: '#475569',
}

function terminalTheme(theme: ThemeId, colorMode: ColorMode) {
  const resolved = resolveTheme(theme, colorMode)
  const accent = terminalAccent(theme, colorMode)
  const light = resolved.endsWith('-light')
  return {
    background: XTERM_BG_TRANSPARENT,
    foreground: TERMINAL_INK[resolved] ?? '#e2e8f0',
    cursor: accent.bright,
    cursorAccent: light ? '#ffffff' : '#020617',
    selectionBackground: hexToRgba(accent.accent, light ? 0.22 : 0.28),
    ...(light ? ANSI_LIGHT : ANSI_DARK),
    green: accent.accent,
    brightGreen: accent.bright,
  }
}

interface Props {
  tabKey: number
  serverId: number
  serverName: string
  registerExec?: (key: number, fn: (cmd: string) => boolean) => void
  unregisterExec?: (key: number) => void
  onDisconnect?: (tabKey: number) => void
}

type Status = 'connecting' | 'connected' | 'closed'

export default function TerminalTab({
  tabKey,
  serverId,
  serverName,
  registerExec,
  unregisterExec,
  onDisconnect,
}: Props) {
  const t = useI18n()
  const wrapRef = useRef<HTMLDivElement>(null)
  const elRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const [status, setStatus] = useState<Status>('connecting')
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  // 选中文字后浮出的「复制」按钮位置（相对终端容器左上角，单位 px）
  const [selBox, setSelBox] = useState<{ top: number; left: number } | null>(null)
  const [copied, setCopied] = useState(false)
  const [hint, setHint] = useState('')
  // 移动端触控快捷键栏
  const [touch] = useState(
    () =>
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 768),
  )
  const [kbOpen, setKbOpen] = useState(false)
  const [stickyCtrl, setStickyCtrl] = useState(false)
  const [stickyAlt, setStickyAlt] = useState(false)
  const sendRawRef = useRef<((data: string) => boolean) | null>(null)
  const stickyCtrlRef = useRef(false)
  const stickyAltRef = useRef(false)
  const clearStickyRef = useRef<() => void>(() => {})
  useEffect(() => {
    stickyCtrlRef.current = stickyCtrl
  }, [stickyCtrl])
  useEffect(() => {
    stickyAltRef.current = stickyAlt
  }, [stickyAlt])
  clearStickyRef.current = () => {
    setStickyCtrl(false)
    setStickyAlt(false)
  }

  const theme = useSettings((s) => s.theme)
  const colorMode = useSettings((s) => s.colorMode)
  const termBg = useSettings((s) => s.termBg)
  const termBgImage = useSettings((s) => s.termBgImage)
  const setTermBg = useSettings((s) => s.setTermBg)

  const cycleBackground = () => {
    const order = CYCLE_ORDER
    const idx = order.indexOf(termBg)
    const next = order[(idx + 1) % order.length]
    setTermBg(next)
  }

  // 复制当前终端选中内容（供浮动按钮调用）
  const handleCopySelection = async () => {
    const term = termRef.current
    const sel = term?.getSelection()
    if (!sel) return
    const ok = await copyText(sel)
    if (!ok) return
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1200)
    term?.focus()
  }

  useEffect(() => {
    const el = elRef.current
    if (!el) return

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      allowProposedApi: true,
      fontFamily: '"JetBrains Mono", "Cascadia Code", Consolas, "Courier New", monospace',
      allowTransparency: true,
      theme: terminalTheme(theme, colorMode),
      scrollback: 5000,
    })
    termRef.current = term
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(el)

    // 页面切到「服务器/设置」时终端容器会被隐藏，尺寸为 0，需跳过自适应
    const doFit = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        try {
          fit.fit()
        } catch {
          /* ignore */
        }
      }
    }
    doFit()

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${proto}://${window.location.host}${withBase('/ws/terminal')}?serverId=${serverId}`)
    setStatus('connecting')
    setError('')

    // 组件卸载 / 重连重建会话时主动关闭，不视为「断开」，不触发 onDisconnect
    let intentionalClose = false

    const send = (obj: unknown) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj))
    }
    const sendResize = () => {
      if (term.cols > 0 && term.rows > 0) {
        send({ type: 'resize', cols: term.cols, rows: term.rows })
      }
    }

    // 用户输入回显追踪：远端会把用户输入原样回显，用括号匹配来标绿
    let echoTarget = ''

    const decorateLine = (line: string) => {
      const leadMatch = ANSI_LEAD_RE.exec(line)
      const lead = leadMatch ? leadMatch[0] : ''
      const rest = line.slice(lead.length)
      if (!rest) return line

      // 1) 用户输入回显 → 绿（优先，避免被错误关键词误判）
      if (echoTarget) {
        let i = 0
        while (i < rest.length && i < echoTarget.length && rest[i] === echoTarget[i]) i++
        if (i > 0) {
          const matched = rest.slice(0, i)
          const tail = rest.slice(i)
          echoTarget = echoTarget.slice(i)
          return `${lead}\x1b[32m${matched}\x1b[0m${tail}`
        }
        // 回显与预期不匹配（如密码不回显）→ 放弃追踪
        echoTarget = ''
      }

      const clean = stripAnsi(rest)
      // 2) 报错 → 红
      if (ERR_RE.test(clean)) return `${lead}\x1b[31m${rest}\x1b[0m`
      // 3) 提示符 → 绿
      if (PROMPT_RE.test(clean)) return `${lead}\x1b[32m${rest}\x1b[0m`
      return line
    }

    // 按行注入 ANSI 颜色。行以 \n 或 \r 分隔；无分隔符的尾部（如未换行的提示符）立即输出
    let pending = ''
    const decorate = (chunk: string) => {
      pending += chunk
      let out = ''
      let buf = pending
      pending = ''
      while (buf.length > 0) {
        const ci = buf.search(/[\r\n]/)
        if (ci === -1) {
          out += decorateLine(buf)
          break
        }
        out += decorateLine(buf.slice(0, ci))
        if (buf[ci] === '\n') {
          out += '\n'
          buf = buf.slice(ci + 1)
        } else {
          out += '\r'
          if (buf[ci + 1] === '\n') {
            out += '\n'
            buf = buf.slice(ci + 2)
          } else {
            buf = buf.slice(ci + 1)
          }
        }
      }
      return out
    }

    ws.onopen = () => {
      setStatus('connected')
      sendResize()
      // 补发连接建立前排队的命令
      if (queuedCmds.length > 0) {
        writeInput(queuedCmds.join('\n'))
        queuedCmds = []
      }
      term.focus()
    }
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data)
        if (m.type === 'output') {
          // 输出到达即认为回显目标已消耗完毕（多数回显不含换行）
          term.write(decorate(m.data))
        } else if (m.type === 'error') {
          setStatus('closed')
          setError(m.message || '连接失败')
          onDisconnect?.(tabKey)
        } else if (m.type === 'closed') {
          setStatus('closed')
          setError(m.reason || '连接已断开')
          onDisconnect?.(tabKey)
        }
      } catch {
        /* 忽略无法解析的消息 */
      }
    }
    ws.onclose = () => {
      setStatus('closed')
      setError((prev) => prev || '连接已断开')
      if (!intentionalClose) onDisconnect?.(tabKey)
    }
    ws.onerror = () => {
      setStatus('closed')
      setError('无法连接服务器')
      onDisconnect?.(tabKey)
    }

    // 供右侧「常用命令 / AI」把命令写入当前会话；返回是否真正写入成功
    let queuedCmds: string[] = []
    const writeInput = (cmd: string) => {
      for (const c of cmd + ' ') if (isPrintable(c)) echoTarget += c
      send({ type: 'input', data: `${cmd}\r` })
    }
    const exec = (cmd: string): boolean => {
      if (ws.readyState === WebSocket.OPEN) {
        writeInput(cmd)
        // 命令写入后把键盘焦点还给终端，方便继续输入
        term.focus()
        return true
      }
      // 连接尚未建立（刚打开标签/刚切换）：排队，等 onopen 后补发
      if (ws.readyState === WebSocket.CONNECTING) {
        queuedCmds.push(cmd)
        return true
      }
      return false
    }
    registerExec?.(tabKey, exec)

    // 触控快捷键栏：直接向会话发送原始字节
    const sendRaw = (data: string): boolean => {
      if (ws.readyState !== WebSocket.OPEN) return false
      for (const c of data) if (isPrintable(c)) echoTarget += c
      send({ type: 'input', data })
      return true
    }
    sendRawRef.current = sendRaw

    // —— 剪贴板提示 ——
    let hintTimer = 0
    const flashHint = (msg: string) => {
      setHint(msg)
      window.clearTimeout(hintTimer)
      hintTimer = window.setTimeout(() => setHint(''), 2600)
    }

    // —— 粘贴 ——
    // 剪贴板「读取」不像写入那样能降级：非安全上下文（http://IP:端口）下
    // navigator.clipboard 不存在，只能提示用户改用 HTTPS 或 localhost。
    const pasteFromClipboard = () => {
      const clip = navigator.clipboard
      if (!clip || typeof clip.readText !== 'function') {
        flashHint('当前环境无法读取剪贴板（需 HTTPS 或 localhost 访问）')
        return
      }
      clip
        .readText()
        .then((txt) => {
          if (!txt) return
          for (const c of txt) if (isPrintable(c)) echoTarget += c
          send({ type: 'input', data: txt })
          term.focus()
        })
        .catch(() => flashHint('浏览器拒绝了剪贴板读取权限'))
    }

    // —— 选区浮动复制按钮 ——
    // xterm 5.x 用 DomRenderer，选区被渲染成 .xterm-selection 下若干绝对定位 div，
    // 其 left/top/width/height 已是相对 .xterm-screen 的像素值 —— 直接读它即可像素级对齐，
    // 无需私有 API。注意该层在 xterm 自己的 requestAnimationFrame 里才刷新，
    // 所以这里用「嵌套两层 rAF」，确保读到的是刷新之后的几何。
    let raf1 = 0
    let raf2 = 0
    const syncSel = () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          const host = elRef.current
          const wrap = wrapRef.current
          if (!host || !wrap || !term.hasSelection()) {
            setSelBox(null)
            return
          }
          const layer = host.querySelector('.xterm-selection')
          const screen = host.querySelector('.xterm-screen')
          const kids = layer ? Array.from(layer.children) : []
          if (!screen || kids.length === 0) {
            setSelBox(null)
            return
          }
          const wrapRect = wrap.getBoundingClientRect()
          const scrRect = screen.getBoundingClientRect()
          const baseX = scrRect.left - wrapRect.left
          const baseY = scrRect.top - wrapRect.top
          let minTop = Infinity
          let maxRight = -Infinity
          for (const k of kids) {
            const s = (k as HTMLElement).style
            const t = parseFloat(s.top) || 0
            const l = parseFloat(s.left) || 0
            const w = parseFloat(s.width) || 0
            if (t < minTop) minTop = t
            if (l + w > maxRight) maxRight = l + w
          }
          if (!Number.isFinite(minTop) || !Number.isFinite(maxRight)) {
            setSelBox(null)
            return
          }
          const BTN = 26
          const GAP = 4
          // 默认贴在选区首行右上角外侧；上方空间不足时改贴首行内侧，避免被容器裁掉
          let top = baseY + minTop - BTN - GAP
          if (top < 2) top = baseY + minTop + 2
          let left = baseX + maxRight - BTN
          const maxLeft = Math.max(2, wrapRect.width - BTN - 2)
          left = Math.min(Math.max(left, 2), maxLeft)
          setSelBox({ top, left })
        })
      })
    }

    // 拖选过程中先收起按钮，松手后按新选区重新定位；双击则改为粘贴。
    let dragging = false
    const onDownCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      // 点在复制按钮上：交给按钮自身的 onClick，不参与选区/粘贴逻辑
      if (target && target.closest('[data-term-copy]')) return
      if (e.detail === 2) {
        // 双击 → 粘贴。捕获阶段拦下并阻止冒泡，避免 xterm 触发「双击选词」
        e.preventDefault()
        e.stopPropagation()
        pasteFromClipboard()
        return
      }
      dragging = true
      setSelBox(null)
    }
    const onUpCapture = () => {
      if (!dragging) return
      dragging = false
      syncSel()
    }
    el.addEventListener('mousedown', onDownCapture, true)
    el.addEventListener('mouseup', onUpCapture, true)

    const selDisposer = term.onSelectionChange(() => {
      setCopied(false)
      syncSel()
    })
    const scrollDisposer = term.onScroll(() => syncSel())
    const resizeDisposer = term.onResize(() => syncSel())

    const dataDisposer = term.onData((d) => {
      // 记录可显示字符作为回显匹配目标（忽略控制序列）
      for (const c of d) if (isPrintable(c)) echoTarget += c
      send({ type: 'input', data: d })
    })

    // Ctrl/Cmd + Shift + C 复制选中内容，Shift + V 粘贴（不发送到远端）。
    // xterm 5.x 该 API 返回 void，会随 term.dispose() 一并清理。
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown') return true
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        const sel = term.getSelection()
        if (sel) copyText(sel)
        return false
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'v') {
        pasteFromClipboard()
        return false
      }
      // 触控快捷键栏的单次 Ctrl / Alt 修饰键：作用于下一次按键（含软键盘输入）
      const sCtrl = stickyCtrlRef.current
      const sAlt = stickyAltRef.current
      if ((sCtrl || sAlt) && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
        let data = e.key
        if (sCtrl) {
          const code = e.key.toUpperCase().charCodeAt(0)
          if (code >= 64 && code <= 95) data = String.fromCharCode(code - 64)
          else if (e.key === ' ') data = '\x00'
        }
        if (sAlt) data = '\x1b' + data
        e.preventDefault()
        sendRaw(data)
        clearStickyRef.current()
        return false
      }
      return true
    })

    const ro = new ResizeObserver(() => {
      doFit()
      sendResize()
    })
    ro.observe(el)

    return () => {
      dataDisposer.dispose()
      selDisposer.dispose()
      scrollDisposer.dispose()
      resizeDisposer.dispose()
      ro.disconnect()
      el.removeEventListener('mousedown', onDownCapture, true)
      el.removeEventListener('mouseup', onUpCapture, true)
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      window.clearTimeout(hintTimer)
      setSelBox(null)
      unregisterExec?.(tabKey)
      sendRawRef.current = null
      intentionalClose = true
      ws.close()
      term.dispose()
      termRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId, retry, tabKey, registerExec, unregisterExec])

  // 主题 / 白天夜间切换：同步终端前景色、光标、选区与 ANSI 配色，不重建会话
  useEffect(() => {
    const term = termRef.current
    if (!term) return
    term.options.theme = terminalTheme(theme, colorMode)
    try {
      term.refresh(0, term.rows - 1)
    } catch {
      /* ignore */
    }
  }, [theme, colorMode])

  const flexreset =
    'flex shrink-0 cursor-pointer items-center justify-center rounded-md bg-canvas/40 text-faint transition-colors duration-150 hover:bg-raise hover:text-ink'

  const kbBtn =
    'flex h-8 min-w-8 shrink-0 cursor-pointer touch-none select-none items-center justify-center rounded-lg border border-line bg-panel-2 px-2 font-mono text-[12px] text-soft transition-colors active:bg-raise'
  const kbOn = 'border-accent/50 bg-accent-dim text-accent-bright'

  function sendKey(data: string) {
    const fn = sendRawRef.current
    if (!fn || !fn(data)) {
      setHint('终端尚未就绪，请稍候')
      window.setTimeout(() => setHint(''), 2000)
      return
    }
    clearStickyRef.current()
  }

  function pressKey(data: string) {
    let out = data
    if ((stickyCtrl || stickyAlt) && data.length === 1) {
      if (stickyCtrl) {
        const code = data.toUpperCase().charCodeAt(0)
        if (code >= 64 && code <= 95) out = String.fromCharCode(code - 64)
      }
      if (stickyAlt) out = '\x1b' + out
    }
    sendKey(out)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="relative flex h-9 shrink-0 items-center justify-between border-b border-line bg-panel/90 px-3">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <StatusDot status={status} />
          <span className="truncate font-medium text-soft">{serverName}</span>
          <span
            className={
              status === 'connected'
                ? 'text-accent-bright'
                : status === 'connecting'
                  ? 'text-warn'
                  : 'text-danger'
            }
          >
            {status === 'connected' ? t('connected') : status === 'connecting' ? t('connecting') : t('disconnected')}
          </span>
          {hint && <span className="truncate text-warn">{hint}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={cycleBackground}
            className={flexreset}
            title={`切换终端背景（当前：${termBg === 'image' ? '自定义图片' : BACKGROUNDS[termBg]?.name ?? termBg}）`}
            aria-label="切换终端背景"
          >
            <LayersIcon size={13} />
          </button>
          {touch && (
            <button
              onClick={() => setKbOpen((v) => !v)}
              className={`${flexreset} gap-1 px-2 text-[11px] ${kbOpen ? 'bg-raise text-accent' : ''}`}
              title={kbOpen ? '收起触控快捷键' : '展开触控快捷键'}
              aria-label={kbOpen ? '收起触控快捷键' : '展开触控快捷键'}
            >
              <BracesIcon size={13} />
              快捷键
            </button>
          )}
        </div>
        {status === 'closed' && (
          <button
            type="button"
            onClick={() => setRetry((r) => r + 1)}
            title={error || '重新连接当前终端'}
            className="absolute left-1/2 top-1/2 inline-flex h-6 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-1 rounded-full border border-accent/35 bg-panel px-2.5 text-[11px] font-semibold text-accent-bright shadow-sm transition-colors duration-150 hover:border-accent/60 hover:bg-accent-dim active:scale-95"
          >
            <RefreshIcon size={12} /> 重新尝试！
          </button>
        )}
      </div>
      {touch && kbOpen && (
        <div className="shrink-0 space-y-1 border-b border-line bg-panel/95 px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => termRef.current?.focus()}
              className={kbBtn}
              title="唤起软键盘"
              aria-label="唤起软键盘"
            >
              键盘
            </button>
            <button
              type="button"
              onClick={() => setStickyCtrl((v) => !v)}
              aria-pressed={stickyCtrl}
              className={`${kbBtn} ${stickyCtrl ? kbOn : ''}`}
              title="单次 Ctrl 修饰键（作用于下一次按键）"
            >
              Ctrl
            </button>
            <button
              type="button"
              onClick={() => setStickyAlt((v) => !v)}
              aria-pressed={stickyAlt}
              className={`${kbBtn} ${stickyAlt ? kbOn : ''}`}
              title="单次 Alt 修饰键（作用于下一次按键）"
            >
              Alt
            </button>
            <button type="button" onClick={() => sendKey('\x1b')} className={kbBtn} title="Esc">
              Esc
            </button>
            <button type="button" onClick={() => sendKey('\t')} className={kbBtn} title="Tab">
              Tab
            </button>
            <button type="button" onClick={() => sendKey('\x1b[A')} className={kbBtn} title="上方向键" aria-label="上方向键">↑</button>
            <button type="button" onClick={() => sendKey('\x1b[B')} className={kbBtn} title="下方向键" aria-label="下方向键">↓</button>
            <button type="button" onClick={() => sendKey('\x1b[D')} className={kbBtn} title="左方向键" aria-label="左方向键">←</button>
            <button type="button" onClick={() => sendKey('\x1b[C')} className={kbBtn} title="右方向键" aria-label="右方向键">→</button>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" onClick={() => sendKey('\x03')} className={kbBtn} title="Ctrl+C 中断">^C</button>
            <button type="button" onClick={() => sendKey('\x04')} className={kbBtn} title="Ctrl+D 退出">^D</button>
            <button type="button" onClick={() => sendKey('\x0c')} className={kbBtn} title="Ctrl+L 清屏">^L</button>
            <button type="button" onClick={() => sendKey('\x1a')} className={kbBtn} title="Ctrl+Z 挂起">^Z</button>
            {['|', '~', '/', '-', '_'].map((k) => (
              <button key={k} type="button" onClick={() => pressKey(k)} className={kbBtn} title={`输入 ${k}`}>
                {k}
              </button>
            ))}
          </div>
        </div>
      )}
      {/* 左右留白，避免终端输出贴边 */}
      <div
        ref={wrapRef}
        className="relative min-h-0 flex-1 px-3 py-1.5"
        style={bgStyle(termBg, termBgImage)}
      >
        <div ref={elRef} className="h-full w-full" />
        {selBox && (
          <button
            data-term-copy
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleCopySelection}
            style={{ top: selBox.top, left: selBox.left }}
            title={copied ? '已复制' : '复制选中内容'}
            aria-label="复制选中内容"
            className="absolute z-20 flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-md border border-line-strong bg-panel/95 text-soft shadow-lg shadow-black/40 backdrop-blur transition-colors duration-150 hover:border-accent/40 hover:text-accent-bright"
          >
            {copied ? (
              <CheckIcon size={14} className="text-accent-bright" />
            ) : (
              <CopyIcon size={14} />
            )}
          </button>
        )}
      </div>
    </div>
  )
}

function StatusDot({ status }: { status: Status }) {
  const cls =
    status === 'connected'
      ? 'bg-accent shadow-[0_0_6px_rgba(34,197,94,0.7)]'
      : status === 'connecting'
        ? 'bg-warn'
        : 'bg-danger'
  return <span className={`h-2 w-2 shrink-0 rounded-full ${cls}`} />
}