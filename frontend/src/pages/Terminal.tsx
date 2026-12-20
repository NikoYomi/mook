import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from '../components/Modal'
import AiPanel from '../components/AiPanel'
import CommonCommands from '../components/CommonCommands'
import ServerInfo from '../components/ServerInfo'
import FileManager from '../components/FileManager'
import TerminalTab from '../terminal/TerminalTab'
import { Toast, useToast } from '../components/Toast'
import { useServers } from '../store/servers'
import { useAiPanel } from '../store/aiPanel'
import { useI18n } from '../utils/i18n'
import {
  CommandIcon,
  FolderOpenIcon,
  PanelLeftIcon,
  PanelRightIcon,
  PlusIcon,
  ServerIcon,
  SparklesIcon,
  TerminalIcon,
  XIcon,
} from '../components/icons'

interface TabInfo {
  key: number
  serverId: number
  name: string
}

const LS_TABS = 'mook.terminal.tabs'
const LS_ACTIVE = 'mook.terminal.active'
const LS_LEFT_W = 'mook.terminal.leftW'
const LS_RIGHT_W = 'mook.terminal.rightW'

// 侧栏宽度范围与默认值（桌面端可拖动调整）
const LEFT_MIN = 220
const LEFT_MAX = 520
const LEFT_DEFAULT = 288
const RIGHT_MIN = 260
const RIGHT_MAX = 640
const RIGHT_DEFAULT = 360
const MIN_TERMINAL_W = 360

function clamp(n: number, min: number, max: number): number {
  return Math.min(Math.max(n, min), Math.max(min, max))
}

function loadWidth(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = Number(localStorage.getItem(key))
    if (Number.isFinite(raw) && raw > 0) return clamp(Math.round(raw), min, max)
  } catch {
    /* ignore */
  }
  return fallback
}

function loadTabs(): TabInfo[] {
  try {
    const raw = localStorage.getItem(LS_TABS)
    if (!raw) return []
    const arr = JSON.parse(raw) as TabInfo[]
    if (!Array.isArray(arr)) return []
    return arr.filter((t) => t && typeof t.serverId === 'number' && typeof t.name === 'string')
  } catch {
    return []
  }
}

export default function Terminal({ serverId }: { serverId?: string }) {
  const t = useI18n()
  const navigate = useNavigate()
  const servers = useServers((s) => s.servers)
  const load = useServers((s) => s.load)

  const [tabs, setTabs] = useState<TabInfo[]>(loadTabs)
  const [active, setActive] = useState<number>(() => {
    const t = loadTabs()
    try {
      const a = Number(localStorage.getItem(LS_ACTIVE))
      return a >= 0 && a < t.length ? a : 0
    } catch {
      return 0
    }
  })
  const [pickerOpen, setPickerOpen] = useState(false)
  // 响应式默认值：窄屏默认收起侧栏；宽屏（≥1440）左右侧栏都打开，中屏只开右侧
  const winW = typeof window !== 'undefined' ? window.innerWidth : 1440
  const [leftOpen, setLeftOpen] = useState(winW >= 1440)
  const [leftTab, setLeftTab] = useState<'info' | 'files'>('info')
  const [sideOpen, setSideOpen] = useState(winW >= 1024)
  const [sideTab, setSideTab] = useState<'commands' | 'ai'>('commands')
  const [leftW, setLeftW] = useState(() => loadWidth(LS_LEFT_W, LEFT_DEFAULT, LEFT_MIN, LEFT_MAX))
  const [rightW, setRightW] = useState(() => loadWidth(LS_RIGHT_W, RIGHT_DEFAULT, RIGHT_MIN, RIGHT_MAX))
  const { toast, showToast } = useToast(2600)

  // 从持久化标签的最大 key 之后开始分配，避免刷新恢复后与已有 key 冲突
  const keyRef = useRef<number>(Math.max(0, ...tabs.map((t) => t.key)) + 1)
  const tabsRef = useRef(tabs)
  const execRef = useRef<Map<number, (cmd: string) => boolean>>(new Map())

  useEffect(() => {
    tabsRef.current = tabs
  }, [tabs])

  useEffect(() => {
    load()
  }, [load])

  // 持久化标签页，刷新后自动恢复
  useEffect(() => {
    try {
      localStorage.setItem(LS_TABS, JSON.stringify(tabs))
    } catch {
      /* ignore */
    }
  }, [tabs])
  useEffect(() => {
    try {
      localStorage.setItem(LS_ACTIVE, String(active))
    } catch {
      /* ignore */
    }
  }, [active])

  // 记住用户拖动后的侧栏宽度
  useEffect(() => {
    try {
      localStorage.setItem(LS_LEFT_W, String(leftW))
    } catch {
      /* ignore */
    }
  }, [leftW])
  useEffect(() => {
    try {
      localStorage.setItem(LS_RIGHT_W, String(rightW))
    } catch {
      /* ignore */
    }
  }, [rightW])

  const handleInfoError = useCallback((msg: string) => showToast(msg, 'err'), [showToast])

  // 侧栏最大宽度：保证终端区域至少保留 MIN_TERMINAL_W
  const maxFor = useCallback(
    (side: 'left' | 'right') => {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
      if (side === 'left') {
        return Math.max(LEFT_MIN, Math.min(LEFT_MAX, vw - (sideOpen ? rightW : 0) - MIN_TERMINAL_W))
      }
      return Math.max(RIGHT_MIN, Math.min(RIGHT_MAX, vw - (leftOpen ? leftW : 0) - MIN_TERMINAL_W))
    },
    [leftOpen, sideOpen, leftW, rightW],
  )

  // 窗口变窄或打开/收起侧栏时收敛侧栏宽度，避免终端被挤没
  useEffect(() => {
    const onResize = () => {
      setLeftW((w) => Math.min(w, maxFor('left')))
      setRightW((w) => Math.min(w, maxFor('right')))
    }
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [maxFor])

  const startResize = (side: 'left' | 'right') => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    const el = e.currentTarget
    const startX = e.clientX
    const startW = side === 'left' ? leftW : rightW
    const min = side === 'left' ? LEFT_MIN : RIGHT_MIN
    const max = maxFor(side)
    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      const next = clamp(side === 'left' ? startW + dx : startW - dx, min, max)
      if (side === 'left') setLeftW(Math.round(next))
      else setRightW(Math.round(next))
    }
    const finish = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', finish)
      el.removeEventListener('pointercancel', finish)
      try {
        el.releasePointerCapture(ev.pointerId)
      } catch {
        /* ignore */
      }
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevSelect
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', finish)
    el.addEventListener('pointercancel', finish)
  }

  const onResizeKey = (side: 'left' | 'right') => (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const delta = (e.key === 'ArrowRight' ? 16 : -16) * (side === 'left' ? 1 : -1)
    const min = side === 'left' ? LEFT_MIN : RIGHT_MIN
    const max = maxFor(side)
    if (side === 'left') setLeftW((w) => clamp(w + delta, min, max))
    else setRightW((w) => clamp(w + delta, min, max))
  }

  const openTab = useCallback((sid: number, name: string) => {
    const prev = tabsRef.current
    const idx = prev.findIndex((t) => t.serverId === sid)
    if (idx >= 0) {
      setActive(idx)
      return
    }
    const key = keyRef.current++
    const next = [...prev, { key, serverId: sid, name }]
    tabsRef.current = next
    setTabs(next)
    setActive(next.length - 1)
  }, [])

  // 根据 URL 中的 serverId 打开/激活标签（首次进入与跨服务器跳转）
  useEffect(() => {
    if (serverId && servers.length > 0) {
      const s = servers.find((x) => x.id === Number(serverId))
      if (s) openTab(s.id, s.name)
    }
  }, [serverId, servers, openTab])

  const closeTab = (key: number) => {
    const idx = tabs.findIndex((t) => t.key === key)
    if (idx < 0) return
    execRef.current.delete(key)
    // 关闭该终端标签：删除它自己的 AI 对话（每个标签的 AI 状态互相独立）
    useAiPanel.getState().remove(key)
    const next = tabs.filter((t) => t.key !== key)
    if (next.length === 0) {
      setTabs([])
      setActive(0)
      navigate('/')
      return
    }
    let newActive = active
    if (active >= next.length) newActive = next.length - 1
    else if (idx < active) newActive = active - 1
    setTabs(next)
    setActive(newActive)
  }

  const registerExec = useCallback((key: number, fn: (cmd: string) => boolean) => {
    execRef.current.set(key, fn)
  }, [])

  const unregisterExec = useCallback((key: number) => {
    execRef.current.delete(key)
  }, [])

  const runCommand = useCallback(
    (cmd: string) => {
      const tab = tabs[active]
      if (!tab) {
        showToast('请先打开一个终端会话', 'err')
        return
      }
      const fn = execRef.current.get(tab.key)
      if (!fn) {
        showToast('终端尚未就绪，请稍候', 'err')
        return
      }
      // 仅在真正写入终端成功时才提示「已发送」，避免连接未就绪时误报成功
      const sent = fn(cmd)
      if (sent) {
        showToast(`已发送：${cmd.trim().split('\n')[0]}`)
      } else {
        showToast('终端连接未就绪，命令未发送，请稍后重试', 'err')
      }
    },
    [tabs, active, showToast],
  )

  // 终端连接断开时删除该标签的 AI 对话
  const onDisconnect = useCallback((tabKey: number) => {
    useAiPanel.getState().remove(tabKey)
  }, [])

  const activeTab = tabs[active]
  const activeServerId = activeTab ? activeTab.serverId : null
  const sidePanel = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-2">
        <button
          onClick={() => setLeftTab('info')}
          title={t('serverInfo')}
          className={`flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors duration-150 ${
            leftTab === 'info'
              ? 'bg-raise text-ink'
              : 'text-soft hover:bg-panel-2 hover:text-ink'
          }`}
        >
          <ServerIcon size={13} className={leftTab === 'info' ? 'text-accent' : 'text-faint'} />
          {t('serverInfo')}
        </button>
        <button
          onClick={() => setLeftTab('files')}
          title={t('fileManager')}
          className={`flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors duration-150 ${
            leftTab === 'files'
              ? 'bg-raise text-ink'
              : 'text-soft hover:bg-panel-2 hover:text-ink'
          }`}
        >
          <FolderOpenIcon size={13} className={leftTab === 'files' ? 'text-accent' : 'text-faint'} />
          {t('fileManager')}
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {leftTab === 'info' ? (
          <ServerInfo serverId={activeServerId} onError={handleInfoError} />
        ) : (
          <FileManager serverId={activeServerId} />
        )}
      </div>
    </div>
  )
  const rightPanel = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-2">
        <button
          onClick={() => setSideTab('commands')}
          title={t('commonCommands')}
          className={`flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors duration-150 ${
            sideTab === 'commands'
              ? 'bg-raise text-ink'
              : 'text-soft hover:bg-panel-2 hover:text-ink'
          }`}
        >
          <CommandIcon size={13} className={sideTab === 'commands' ? 'text-accent' : 'text-faint'} />
          {t('commonCommands')}
        </button>
        <button
          onClick={() => setSideTab('ai')}
          title={t('aiAssistant')}
          className={`flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors duration-150 ${
            sideTab === 'ai' ? 'bg-raise text-ink' : 'text-soft hover:bg-panel-2 hover:text-ink'
          }`}
        >
          <SparklesIcon size={13} className={sideTab === 'ai' ? 'text-accent' : 'text-faint'} />
          {t('aiAssistant')}
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {sideTab === 'commands' ? (
          <CommonCommands onRun={runCommand} serverId={activeServerId} />
        ) : (
          <AiPanel onRun={runCommand} ownerKey={activeTab?.key ?? null} serverName={activeTab?.name} />
        )}
      </div>
    </div>
  )

  // 侧栏拖动手柄（仅桌面端显示；移动端侧栏为覆盖抽屉）
  const resizeHandle = (side: 'left' | 'right') => (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={side === 'left' ? '调整左侧栏宽度' : '调整右侧栏宽度'}
      aria-valuemin={side === 'left' ? LEFT_MIN : RIGHT_MIN}
      aria-valuemax={maxFor(side)}
      aria-valuenow={side === 'left' ? leftW : rightW}
      tabIndex={0}
      title="拖动调整宽度，双击恢复默认"
      onPointerDown={startResize(side)}
      onKeyDown={onResizeKey(side)}
      onDoubleClick={() => (side === 'left' ? setLeftW(LEFT_DEFAULT) : setRightW(RIGHT_DEFAULT))}
      className="group relative hidden w-1.5 shrink-0 cursor-col-resize touch-none select-none outline-none md:block"
    >
      <span
        className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line transition-colors duration-150 group-hover:bg-accent/60 group-focus-visible:bg-accent/60"
        aria-hidden="true"
      />
      <span
        className="absolute left-1/2 top-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-line-strong opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden="true"
      />
    </div>
  )

  return (
    <div className="relative flex h-full flex-col bg-app">
      {/* 标签栏 */}
      <div className="flex h-11 shrink-0 items-stretch border-b border-line/80 bg-panel/50">
        <div className="flex shrink-0 items-center border-r border-line px-2">
          <button
            onClick={() => setLeftOpen((v) => !v)}
            className={`icon-btn h-8 w-8 ${leftOpen ? 'bg-raise text-accent' : ''}`}
            title={leftOpen ? '收起左侧栏（服务器信息 / 文件）' : '展开左侧栏（服务器信息 / 文件）'}
            aria-label={leftOpen ? '收起左侧栏' : '展开左侧栏'}
          >
            <PanelLeftIcon size={15} />
          </button>
        </div>

        <div
          className="flex min-w-0 flex-1 items-stretch overflow-x-auto"
          role="tablist"
          aria-label="终端标签"
        >
          {tabs.map((tab, i) => (
            <div
              key={tab.key}
              onClick={() => setActive(i)}
              onKeyDown={(e) => {
                // 忽略来自标签内关闭按钮等子元素的按键事件
                if (e.target !== e.currentTarget) return
                const list = e.currentTarget.parentElement
                const tabEls = list
                  ? Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'))
                  : []
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setActive(i)
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault()
                  const n = (i + 1) % tabs.length
                  setActive(n)
                  tabEls[n]?.focus()
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault()
                  const n = (i - 1 + tabs.length) % tabs.length
                  setActive(n)
                  tabEls[n]?.focus()
                }
              }}
              role="tab"
              tabIndex={i === active ? 0 : -1}
              aria-selected={i === active}
              className={`group flex shrink-0 cursor-pointer items-center gap-2 border-r border-line px-3.5 text-[13px] transition-colors duration-150 ${
                i === active
                  ? 'bg-canvas text-ink shadow-[inset_0_-2px_0_0_var(--color-accent)]'
                  : 'text-soft hover:bg-panel-2 hover:text-ink'
              }`}
            >
              <TerminalIcon size={13} className={i === active ? 'text-accent' : 'text-faint'} />
              <span className="max-w-[10rem] truncate">{tab.name}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  closeTab(tab.key)
                }}
                className="rounded p-0.5 text-faint transition-colors duration-150 hover:bg-raise hover:text-ink"
                title="关闭标签"
                aria-label={`关闭 ${tab.name}`}
              >
                <XIcon size={13} />
              </button>
            </div>
          ))}
          <button
            onClick={() => setPickerOpen(true)}
            className="flex shrink-0 cursor-pointer items-center gap-1.5 px-3.5 text-[13px] text-soft transition-colors duration-150 hover:bg-panel-2 hover:text-ink"
            title="新建终端"
          >
            <PlusIcon size={14} />
            <span className="hidden sm:inline">新建终端</span>
          </button>
          {tabs.length === 0 && (
            <span className="flex items-center px-3 text-xs text-faint">{t('noTerminals')}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center border-l border-line px-2">
          <button
            onClick={() => setSideOpen((v) => !v)}
            className={`icon-btn h-8 w-8 ${sideOpen ? 'bg-raise text-accent' : ''}`}
            title={sideOpen ? '收起右侧栏（常用命令 / AI）' : '展开右侧栏（常用命令 / AI）'}
            aria-label={sideOpen ? '收起右侧栏' : '展开右侧栏'}
          >
            <PanelRightIcon size={15} />
          </button>
        </div>
      </div>

      {/* 主体 */}
      <div className="relative flex min-h-0 flex-1">
        {(leftOpen || sideOpen) && (
          <div
            className="absolute inset-0 z-20 bg-black/50 md:hidden"
            onClick={() => {
              setLeftOpen(false)
              setSideOpen(false)
            }}
            aria-hidden="true"
          />
        )}
        {/* 左侧栏：服务器信息 + 文件管理 */}
        {leftOpen && (
          <>
            <aside
              style={{ '--left-w': `${leftW}px` } as CSSProperties}
              className="absolute inset-y-0 left-0 z-30 flex w-[min(20rem,86vw)] shrink-0 flex-col border-r border-line bg-panel/95 md:static md:z-auto md:w-[var(--left-w)] md:border-r-0 md:bg-panel/80"
            >
              {sidePanel}
            </aside>
            {resizeHandle('left')}
          </>
        )}

        <div className="min-w-0 flex-1">
          {tabs.length === 0 ? (
            <div className="flex h-full min-w-0 items-center justify-center overflow-y-auto p-4">
              <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-line bg-panel/60 px-6 py-10 text-center sm:px-10 sm:py-12">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent-dim text-accent ring-1 ring-accent/20">
                  <TerminalIcon size={26} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{t('noTerminalOpen')}</p>
                </div>
                <button
                  className="btn-primary shrink-0"
                  onClick={() => setPickerOpen(true)}
                  title={t('selectServer')}
                >
                  <ServerIcon size={15} /> {t('selectServer')}
                </button>
              </div>
            </div>
          ) : (
            // 所有标签页常驻挂载，切换时仅通过 CSS 显隐，保证 SSH 会话与历史记录不丢失
            tabs.map((tab, i) => (
              <div key={tab.key} className={i === active ? 'h-full' : 'hidden'}>
                <TerminalTab
                  tabKey={tab.key}
                  serverId={tab.serverId}
                  serverName={tab.name}
                  registerExec={registerExec}
                  unregisterExec={unregisterExec}
                  onDisconnect={onDisconnect}
                />
              </div>
            ))
          )}
        </div>

        {/* 右侧栏：常用命令（默认）+ AI 助手 */}
        {sideOpen && (
          <>
            {resizeHandle('right')}
            <aside
              style={{ '--right-w': `${rightW}px` } as CSSProperties}
              className="absolute inset-y-0 right-0 z-30 flex w-[min(20rem,86vw)] shrink-0 flex-col border-l border-line bg-panel/95 md:static md:z-auto md:w-[var(--right-w)] md:border-l-0 md:bg-panel/80"
            >
              {rightPanel}
            </aside>
          </>
        )}
      </div>

      {/* 服务器选择 */}
      <Modal
        open={pickerOpen}
        title={t('selectServer')}
        description="选择一个服务器打开新的终端标签"
        onClose={() => setPickerOpen(false)}
      >
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {servers.length === 0 && (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong py-8 text-center">
              <ServerIcon size={22} className="text-faint" />
              <p className="text-[13px] text-soft">暂无服务器，请先到「服务器」页添加。</p>
            </div>
          )}
          {servers.map((s) => {
            const opened = tabs.some((tab) => tab.serverId === s.id)
            return (
              <button
                key={s.id}
                disabled={opened}
                onClick={() => {
                  openTab(s.id, s.name)
                  setPickerOpen(false)
                }}
                title={opened ? '该服务器已在终端打开' : `打开 ${s.name} 的终端`}
                className="flex w-full cursor-pointer flex-col items-start gap-1 rounded-xl border border-line bg-panel-2 px-3.5 py-2.5 text-left text-[13px] transition-colors duration-150 hover:border-line-strong hover:bg-raise disabled:cursor-not-allowed disabled:opacity-50 sm:flex-row sm:items-center sm:justify-between sm:gap-2"
              >
                <span className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                  <ServerIcon size={15} className="shrink-0 text-accent" />
                  <span className="truncate font-medium text-ink">{s.name}</span>
                </span>
                <span className="w-full truncate pl-[23px] font-mono text-[11px] text-faint sm:w-auto sm:max-w-[55%] sm:pl-0 sm:text-right">
                  {s.username}@{s.host}:{s.port}
                </span>
              </button>
            )
          })}
        </div>
      </Modal>

      <Toast toast={toast} />
    </div>
  )
}
