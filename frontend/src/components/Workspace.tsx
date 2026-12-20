import type { ComponentType } from 'react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../store/auth'
import { useAi } from '../store/ai'
import { useCommands } from '../store/commands'
import { useVersion } from '../store/version'
import { useSettings } from '../store/settings'
import { useI18n } from '../utils/i18n'
import Servers from '../pages/Servers'
import type { SettingsTab } from '../pages/Settings'
import { friendlyModelName } from '../utils/command'
import { APP_VERSION } from '../version'
import UpdateNotice, {
  ignoreUpdateVersion,
  isUpdateIgnored,
  isUpdateSnoozed,
  snoozeUpdateVersion,
} from './UpdateNotice'
import {
  ChevronDownIcon,
  CommandIcon,
  HistoryIcon,
  LogOutIcon,
  MoonIcon,
  ServerIcon,
  SunIcon,
  ThemeAutoIcon,
  SettingsIcon,
  TerminalIcon,
  UserIcon,
  ZapIcon,
} from './icons'
import type { IconProps } from './icons'

// 按需加载重型页面/弹窗：首屏（服务器页）不加载 xterm 与设置代码
const Terminal = lazy(() => import('../pages/Terminal'))
const SettingsModal = lazy(() => import('../pages/Settings'))
const Audit = lazy(() => import('../pages/Audit'))
const Commands = lazy(() => import('../pages/Commands'))

type View = 'terminal' | 'servers' | 'commands' | 'audit'

function viewOf(pathname: string): View {
  if (pathname.startsWith('/terminal')) return 'terminal'
  if (pathname.startsWith('/commands')) return 'commands'
  if (pathname.startsWith('/audit')) return 'audit'
  return 'servers'
}

interface NavItem {
  key: View
  label: string
  to: string
  icon: ComponentType<IconProps>
}

function navItems(t: (k: string) => string): NavItem[] {
  return [
    { key: 'servers', label: t('servers'), to: '/', icon: ServerIcon },
    { key: 'terminal', label: t('terminal'), to: '/terminal', icon: TerminalIcon },
    { key: 'commands', label: t('commands'), to: '/commands', icon: CommandIcon },
    { key: 'audit', label: t('audit'), to: '/audit', icon: HistoryIcon },
  ]
}

function AiBadge({ onOpen }: { onOpen: () => void }) {
  const settings = useAi((s) => s.settings)
  const validated = Boolean(settings?.validated)

  return (
    <button
      onClick={onOpen}
      title={validated ? '点击配置 / 修改 AI 密钥' : '尚未启用，点击去设置 AI 密钥'}
      className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors duration-150 sm:px-3 ${
        validated
          ? 'border-accent/25 bg-accent-dim text-accent-bright hover:bg-accent/20'
          : 'border-line bg-panel-2/60 text-faint hover:border-line-strong hover:text-soft'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${validated ? 'bg-accent' : 'bg-faint/60'}`}
        aria-hidden="true"
      />
      <ZapIcon size={12} className="hidden sm:block" />
      <span className="max-w-[5rem] truncate sm:max-w-[10rem]">
        {validated ? `AI · ${friendlyModelName(settings?.model ?? '')}` : 'AI 未启用'}
      </span>
    </button>
  )
}

export default function Workspace() {
  const t = useI18n()
  const { pathname } = useLocation()
  const terminalMatch = pathname.match(/^\/terminal\/(\d+)/)
  const navigate = useNavigate()
  const user = useAuth((s) => s.user)
  const logout = useAuth((s) => s.logout)
  const refreshAi = useAi((s) => s.refresh)
  const initCommands = useCommands((s) => s.init)
  const checkVersion = useVersion((s) => s.check)
  const autoCheck = useVersion((s) => s.autoCheck)
  const versionInfo = useVersion((s) => s.info)
  const colorMode = useSettings((s) => s.colorMode)
  const cycleColorMode = useSettings((s) => s.cycleColorMode)
  const colorModeLabel = colorMode === 'light' ? '白天' : colorMode === 'dark' ? '夜间' : '自动'
  const nextColorModeLabel = colorMode === 'light' ? '夜间' : colorMode === 'dark' ? '自动' : '白天'
  const [closedNotice, setClosedNotice] = useState<string | null>(null)
  const view = viewOf(pathname)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general')
  // 终端页首次访问后才挂载（之后保持常驻，切页不丢 SSH 会话）
  const [terminalMounted, setTerminalMounted] = useState(view === 'terminal')

  useEffect(() => {
    if (view === 'terminal') setTerminalMounted(true)
  }, [view])

  useEffect(() => {
    refreshAi()
  }, [refreshAi])

  useEffect(() => {
    initCommands()
  }, [initCommands])

  // 登录后自动检查最新版本（可在设置 → 关于关闭），每 6 小时复查一次
  useEffect(() => {
    if (!autoCheck) return
    void checkVersion()
    const timer = window.setInterval(() => void checkVersion(), 6 * 60 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [checkVersion, autoCheck])

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  async function handleLogout() {
    setMenuOpen(false)
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="relative z-10 flex h-full flex-col bg-app">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-panel focus:px-3 focus:py-2 focus:text-[13px] focus:text-ink focus:shadow-xl"
      >
        跳到主要内容
      </a>
      <header className="glass relative z-40 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line/80 px-3 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <button
            onClick={() => navigate('/')}
            title="Mook"
            className="flex cursor-pointer items-center gap-2.5 rounded-lg pr-1 transition-opacity duration-150 hover:opacity-85"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-dim text-accent ring-1 ring-accent/20">
              <TerminalIcon size={17} />
            </span>
            <span className="font-display hidden text-[17px] font-semibold tracking-tight text-ink sm:inline">
              Mook
            </span>
          </button>

          <nav
            className="flex items-center gap-0.5 rounded-xl border border-line bg-panel-2/70 p-1"
            aria-label="主导航"
          >
            {navItems(t).map((item) => {
              const active = view === item.key
              const Icon = item.icon
              return (
                <button
                  key={item.key}
                  onClick={() => navigate(item.to)}
                  aria-current={active ? 'page' : undefined}
                  title={item.label}
                  className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 sm:px-3 ${
                    active
                      ? 'bg-panel text-ink shadow-sm shadow-black/20'
                      : 'text-soft hover:text-ink'
                  }`}
                >
                  <Icon size={15} className={active ? 'text-accent' : 'text-faint'} />
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              )
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <AiBadge
            onOpen={() => {
              setSettingsTab('ai')
              setSettingsOpen(true)
            }}
          />

          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2 text-[13px] transition-colors duration-150 ${
                menuOpen
                  ? 'border-line-strong bg-raise text-ink'
                  : 'border-line bg-panel-2/60 text-soft hover:border-line-strong hover:text-ink'
              }`}
              title="账户"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-dim text-accent">
                <UserIcon size={12} />
              </span>
              <span className="hidden max-w-[8rem] truncate sm:inline">{user}</span>
              <ChevronDownIcon
                size={13}
                className={`transition-transform duration-150 ${menuOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 overflow-hidden rounded-2xl border border-line bg-panel p-1.5 shadow-2xl shadow-black/50"
              >
                <div className="flex items-center gap-2.5 px-2 pb-2.5 pt-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-accent/20 bg-accent-dim text-accent">
                    <UserIcon size={14} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold leading-tight text-ink">{user}</div>
                    <div className="mt-0.5 text-[11px] leading-tight text-faint">{t('admin')}</div>
                  </div>
                </div>
                <div className="space-y-0.5 border-t border-line px-0.5 pt-1.5">
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      setSettingsTab('general')
                      setSettingsOpen(true)
                    }}
                    title={t('settings')}
                    className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-[12.5px] text-soft transition-colors duration-150 hover:bg-panel-2 hover:text-ink"
                  >
                    <SettingsIcon size={14} />
                    {t('settings')}
                  </button>
                  <button
                    role="menuitem"
                    onClick={handleLogout}
                    title={t('logout')}
                    className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-[12.5px] text-soft transition-colors duration-150 hover:bg-danger-dim hover:text-danger"
                  >
                    <LogOutIcon size={14} />
                    {t('logout')}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={cycleColorMode}
            title={`当前：${colorModeLabel} · 点击切换为${nextColorModeLabel}主题`}
            aria-label={`外观模式：${colorModeLabel}，点击切换为${nextColorModeLabel}`}
            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-panel-2/60 px-2 text-[13px] text-soft transition-colors duration-150 hover:border-line-strong hover:text-ink"
            data-color-mode={colorMode}
          >
            {colorMode === 'light' ? (
              <SunIcon size={14} />
            ) : colorMode === 'dark' ? (
              <MoonIcon size={14} />
            ) : (
              <ThemeAutoIcon size={14} />
            )}
            <span className="hidden sm:inline">{colorModeLabel}</span>
          </button>
        </div>
      </header>

      <main id="main-content" className="relative min-h-0 flex-1">
        {/* 终端页面常驻挂载：切到服务器时保留会话，返回无需重连 */}
        {terminalMounted && (
          <div className={view === 'terminal' ? 'h-full' : 'hidden'}>
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-xs text-faint">
                  正在加载终端…
                </div>
              }
            >
              <Terminal serverId={terminalMatch ? terminalMatch[1] : undefined} />
            </Suspense>
          </div>
        )}
        {view === 'servers' && <Servers />}
        {view === 'commands' && (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-xs text-faint">
                正在加载常用命令…
              </div>
            }
          >
            <Commands />
          </Suspense>
        )}
        {view === 'audit' && (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-xs text-faint">
                正在加载审计日志…
              </div>
            }
          >
            <Audit />
          </Suspense>
        )}
      </main>

      <footer className="flex shrink-0 flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 border-t border-line/70 px-4 py-1.5 text-[11px] leading-5 text-faint">
        <span>
          © 2025 - 2026{' '}
          <a
            href="https://github.com/NikoYomi"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors duration-150 hover:text-ink"
          >
            NikoYomi
          </a>
        </span>
        <span className="opacity-40" aria-hidden="true">·</span>
        <a
          href="https://github.com/NikoYomi/mook"
          target="_blank"
          rel="noopener noreferrer"
          title="打开 Mook GitHub 项目主页"
          className="transition-colors duration-150 hover:text-ink"
        >
          Mook v{versionInfo?.current ?? APP_VERSION}
        </a>
        {versionInfo?.has_update && versionInfo.latest ? (
          <>
            <span className="opacity-40" aria-hidden="true">·</span>
            <a
              href={versionInfo.release_url || 'https://github.com/NikoYomi/mook/releases'}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-danger transition-opacity duration-150 hover:opacity-80"
              title={`发现新版本 v${versionInfo.latest}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden="true" />
              发现新版本 v{versionInfo.latest}
            </a>
          </>
        ) : null}
      </footer>

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            initialTab={settingsTab}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {(() => {
        const latest = versionInfo?.has_update && versionInfo.latest ? versionInfo.latest : ''
        const show =
          Boolean(latest) &&
          closedNotice !== latest &&
          !isUpdateIgnored(latest) &&
          !isUpdateSnoozed(latest)
        if (!show || !versionInfo) return null
        return (
          <UpdateNotice
            info={versionInfo}
            onClose={() => setClosedNotice(latest)}
            onSnooze={() => {
              snoozeUpdateVersion(latest)
              setClosedNotice(latest)
            }}
            onIgnore={() => {
              ignoreUpdateVersion(latest)
              setClosedNotice(latest)
            }}
          />
        )
      })()}
    </div>
  )
}
