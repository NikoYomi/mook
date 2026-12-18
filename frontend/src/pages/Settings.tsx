import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Modal from '../components/Modal'
import { useAuth } from '../store/auth'
import { useVersion } from '../store/version'
import { useI18n } from '../utils/i18n'
import { APP_VERSION } from '../version'
import {
  AlertIcon,
  CheckCircleIcon,
  DatabaseIcon,
  KeyIcon,
  SettingsIcon,
  SparklesIcon,
  TerminalIcon,
  UserIcon,
} from '../components/icons'
import GeneralTab from './settings/GeneralTab'
import AiTab from './settings/AiTab'
import KeysTab from './settings/KeysTab'
import DataTab from './settings/DataTab'
import AboutTab from './settings/AboutTab'

export type SettingsTab = 'general' | 'ai' | 'keys' | 'data' | 'about'

interface Props {
  open: boolean
  initialTab?: SettingsTab
  onClose: () => void
}

export default function SettingsModal({ open, initialTab = 'general', onClose }: Props) {
  const t = useI18n()
  const user = useAuth((s) => s.user)
  const versionInfo = useVersion((s) => s.info)
  const hasUpdate = Boolean(versionInfo?.has_update && versionInfo?.latest)
  const [tab, setTab] = useState<SettingsTab>(initialTab)

  // 悬浮提示（2 秒自动消失）
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  const showToast = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ type, msg })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2000)
  }

  // 外部指定初始子菜单时同步
  useEffect(() => {
    if (open) setTab(initialTab)
  }, [open, initialTab])

  const menu: { key: SettingsTab; label: string; icon: typeof SparklesIcon }[] = [
    { key: 'general', label: t('general'), icon: SettingsIcon },
    { key: 'ai', label: t('ai'), icon: SparklesIcon },
    { key: 'keys', label: t('keys'), icon: KeyIcon },
    { key: 'data', label: t('data'), icon: DatabaseIcon },
    { key: 'about', label: t('about'), icon: TerminalIcon },
  ]

  return (
    <>
      <Modal
        open={open}
        title="设置"
        onClose={onClose}
        width="2xl"
        height="h-[720px]"
        bodyClassName="overflow-hidden p-0"
      >
        <div className="flex h-full min-h-0 flex-col sm:flex-row">
          {/* 子菜单：移动端自动换行全部可见，桌面端为左侧竖排 */}
          <nav className="flex shrink-0 flex-wrap gap-1 border-b border-line p-2 sm:w-52 sm:flex-col sm:flex-nowrap sm:gap-0.5 sm:border-b-0 sm:border-r sm:bg-panel-2/40 sm:p-3">
            {menu.map((item) => {
              const Icon = item.icon
              const active = tab === item.key
              return (
                <button
                  key={item.key}
                  onClick={() => setTab(item.key)}
                  title={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-1 basis-[calc(33.333%-0.25rem)] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium transition-colors duration-150 sm:flex-none sm:basis-auto sm:justify-start sm:gap-2.5 sm:rounded-xl sm:px-3 sm:py-2.5 sm:text-[13px] ${
                    active
                      ? 'bg-accent-dim text-accent-bright'
                      : 'text-soft hover:bg-panel hover:text-ink'
                  }`}
                >
                  <Icon size={15} className={active ? 'text-accent' : 'text-faint'} />
                  {item.label}
                </button>
              )
            })}
            <div className="mt-auto hidden px-3 pb-1 pt-4 text-[11px] leading-relaxed text-faint sm:block">
              <div className="flex items-center gap-1.5">
                <UserIcon size={12} className="shrink-0" />
                <span className="truncate">{user}</span>
              </div>
              <button
                type="button"
                onClick={() => setTab('about')}
                className="mt-0.5 flex cursor-pointer items-center gap-1.5 text-left transition-colors duration-150 hover:text-soft"
                title={hasUpdate ? `发现新版本 v${versionInfo?.latest}，点击查看` : '查看版本信息'}
              >
                <span>Mook v{versionInfo?.current ?? APP_VERSION}</span>
                {hasUpdate && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger"
                    role="img"
                    aria-label="发现新版本"
                  />
                )}
              </button>
            </div>
          </nav>

          {/* 内容区：五个子页常驻挂载、CSS 显隐，切换子页不丢未保存输入 */}
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4 sm:px-7 sm:py-6">
            <div className={tab === 'general' ? 'block' : 'hidden'}>
              <GeneralTab showToast={showToast} onClose={onClose} />
            </div>
            <div className={tab === 'ai' ? 'block' : 'hidden'}>
              <AiTab showToast={showToast} />
            </div>
            <div className={tab === 'keys' ? 'block' : 'hidden'}>
              <KeysTab showToast={showToast} active={tab === 'keys'} />
            </div>
            <div className={tab === 'data' ? 'block' : 'hidden'}>
              <DataTab showToast={showToast} />
            </div>
            <div className={tab === 'about' ? 'block' : 'hidden'}>
              <AboutTab />
            </div>
          </div>
        </div>

        {/* 悬浮提示（2 秒自动消失） */}
        {toast &&
          createPortal(
            <div className="pointer-events-none fixed inset-x-0 top-4 z-[80] flex justify-center px-4" role="status" aria-live="polite">
              <div
                className={`flex max-w-md items-center gap-2 rounded-xl border px-4 py-2.5 text-[13px] shadow-xl shadow-black/40 backdrop-blur ${
                  toast.type === 'ok'
                    ? 'border-accent/25 bg-panel/95 text-ink'
                    : 'border-danger/30 bg-danger-dim/95 text-danger'
                }`}
              >
                {toast.type === 'ok' ? (
                  <CheckCircleIcon size={15} className="shrink-0 text-accent" />
                ) : (
                  <AlertIcon size={15} className="shrink-0 text-danger" />
                )}
                <span className="min-w-0 break-words">{toast.msg}</span>
              </div>
            </div>,
            document.body
          )}
      </Modal>
    </>
  )
}
