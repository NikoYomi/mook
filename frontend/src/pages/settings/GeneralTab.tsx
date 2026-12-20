import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../../api/client'
import { useAuth } from '../../store/auth'
import { useSettings, resolveScheme, type ThemeId } from '../../store/settings'
import { BACKGROUNDS, CYCLE_ORDER, bgStyle } from '../../terminal/backgrounds'
import { useI18n } from '../../utils/i18n'
import { MIN_PASSWORD_LEN } from '../../utils/password'
import { isDragSelectingInside } from '../../utils/selection'
import {
  CheckCircleIcon,
  EyeIcon,
  EyeOffIcon,
  KeyIcon,
  LayersIcon,
  LoaderIcon,
  SettingsIcon,
  ShieldIcon,
  UploadIcon,
  UserIcon,
} from '../../components/icons'
import { SettingsCard, SettingsHeader } from './ui'

const THEME_PREVIEWS: Record<ThemeId, Record<'light' | 'dark', { bg: string; accent: string; ink: string }>> = {
  native: {
    light: { bg: '#ffffff', accent: '#15803d', ink: '#16181d' },
    dark: { bg: '#0c121d', accent: '#10b981', ink: '#eef2f7' },
  },
  claude: {
    light: { bg: '#faf9f5', accent: '#c96442', ink: '#1f1e1d' },
    dark: { bg: '#262624', accent: '#d97757', ink: '#f5f4ef' },
  },
  gpt: {
    light: { bg: '#ffffff', accent: '#10a37f', ink: '#0d0d0d' },
    dark: { bg: '#2f2f2f', accent: '#10a37f', ink: '#ececec' },
  },
  deepseek: {
    light: { bg: '#f9f8f7', accent: '#4d6bfe', ink: '#0f1115' },
    dark: { bg: '#0a0a0c', accent: '#6799fe', ink: '#ededf0' },
  },
}

interface Props {
  showToast: (msg: string, type?: 'ok' | 'err') => void
  onClose: () => void
}

export default function GeneralTab({ showToast, onClose }: Props) {
  const t = useI18n()
  const user = useAuth((s) => s.user)
  const setUsername = useAuth((s) => s.setUsername)

  const [username, setUsernameInput] = useState('')
  const [accountBusy, setAccountBusy] = useState(false)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwdVerified, setPwdVerified] = useState(false)
  const [verifyBusy, setVerifyBusy] = useState(false)
  const [showOldPwd, setShowOldPwd] = useState(false)
  const [showNewPwd, setShowNewPwd] = useState(false)
  const [showConfirmPwd, setShowConfirmPwd] = useState(false)
  const [pwdChangeOpen, setPwdChangeOpen] = useState(false)
  const pwdBoxRef = useRef<HTMLDivElement>(null)

  const theme = useSettings((s) => s.theme)
  const colorMode = useSettings((s) => s.colorMode)
  const scheme = resolveScheme(colorMode)
  const english = useSettings((s) => s.english)
  const setTheme = useSettings((s) => s.setTheme)
  const setEnglish = useSettings((s) => s.setEnglish)
  const termBg = useSettings((s) => s.termBg)
  const termBgImage = useSettings((s) => s.termBgImage)
  const setTermBg = useSettings((s) => s.setTermBg)
  const setTermBgImage = useSettings((s) => s.setTermBgImage)
  const resetTermBg = useSettings((s) => s.resetTermBg)
  const bgUploadRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setUsernameInput(user ?? '')
  }, [user])

  async function handleUsername(e: FormEvent) {
    e.preventDefault()
    const name = username.trim()
    if (!name) {
      showToast('用户名不能为空', 'err')
      return
    }
    setAccountBusy(true)
    try {
      const res = await api.changeUsername(name)
      setUsername(res.username)
      showToast('用户名已更新，下次登录请使用新用户名')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '修改失败', 'err')
    } finally {
      setAccountBusy(false)
    }
  }

  async function handlePassword(e: FormEvent) {
    e.preventDefault()
    if (newPassword.length < MIN_PASSWORD_LEN) {
      showToast(`新密码至少 ${MIN_PASSWORD_LEN} 位`, 'err')
      return
    }
    if (newPassword !== confirmPassword) {
      showToast('两次输入的新密码不一致', 'err')
      return
    }
    setAccountBusy(true)
    try {
      await api.changePassword(oldPassword, newPassword)
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPwdChangeOpen(false)
      showToast('密码已更新，请重新登录')
      // 服务端已使全部会话失效：清空本地登录态并关闭设置，跳转登录页
      useAuth.setState({ user: null })
      onClose()
    } catch (err) {
      showToast(err instanceof Error ? err.message : '修改失败', 'err')
    } finally {
      setAccountBusy(false)
    }
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault()
    if (!oldPassword) {
      showToast('请输入当前密码', 'err')
      return
    }
    setVerifyBusy(true)
    try {
      await api.verifyPassword(oldPassword)
      setPwdVerified(true)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '当前密码错误', 'err')
    } finally {
      setVerifyBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <SettingsHeader
        title={t('general')}
        description="账户安全、界面外观与终端显示偏好"
        icon={<SettingsIcon size={17} />}
      />

      {/* 账户安全 */}
      <SettingsCard
        title="账户安全"
        description="登录 Mook 使用的用户名与密码"
        icon={<ShieldIcon size={14} />}
      >
        <div className="space-y-4">
          <form onSubmit={handleUsername} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="block min-w-0 flex-1">
              <span className="label">用户名</span>
              <div className="relative">
                <UserIcon
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                />
                <input
                  value={username}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  className="input pl-9"
                  placeholder="admin"
                />
              </div>
            </label>
            <button
              type="submit"
              disabled={accountBusy}
              className="btn-primary flex-none"
              title="保存新的用户名"
            >
              保存用户名
            </button>
          </form>
          <div className="flex flex-col gap-2.5 border-t border-line/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-ink">登录密码</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-soft">
                修改后所有已登录会话将失效，需要使用新密码重新登录
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPwdChangeOpen(true)
                setPwdVerified(false)
                setOldPassword('')
                setNewPassword('')
                setConfirmPassword('')
              }}
              className="btn-ghost flex-none self-start hover:border-danger/40 hover:bg-danger-dim hover:text-danger sm:self-auto"
              title="通过弹窗验证当前密码后设置新密码"
            >
              <KeyIcon size={14} /> 修改登录密码
            </button>
          </div>
        </div>
      </SettingsCard>

      {/* 外观 */}
      <SettingsCard
        title={t('appearance')}
        description="主题配色与界面语言，切换后立即生效"
        icon={<SettingsIcon size={14} />}
      >
        <div className="space-y-4">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-medium text-ink">{t('theme')}</span>
              <span className="text-[11px] text-faint">
                当前{scheme === 'dark' ? '夜间' : '白天'}
                {colorMode === 'auto' ? '（自动）' : ''}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { value: 'native', label: '原生' },
                  { value: 'claude', label: 'Claude' },
                  { value: 'gpt', label: 'GPT' },
                  { value: 'deepseek', label: 'DeepSeek' },
                ] as { value: ThemeId; label: string }[]
              ).map((opt) => {
                const p = THEME_PREVIEWS[opt.value][scheme]
                const active = theme === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTheme(opt.value)}
                    title={`切换到${opt.label}主题`}
                    aria-pressed={active}
                    className={`group cursor-pointer rounded-xl border p-2 text-left transition-all duration-150 ${
                      active
                        ? 'border-accent/60 bg-accent-dim/40 ring-2 ring-accent/20'
                        : 'border-line bg-canvas/40 hover:border-line-strong hover:bg-panel'
                    }`}
                  >
                    <span
                      className="flex h-12 w-full items-center gap-1.5 rounded-lg border border-black/5 p-2"
                      style={{ background: p.bg }}
                      aria-hidden="true"
                    >
                      <span
                        className="h-full w-1.5 rounded-full"
                        style={{ background: p.accent }}
                      />
                      <span className="flex flex-col gap-1">
                        <span
                          className="block h-1.5 w-9 rounded-full"
                          style={{ background: p.ink }}
                        />
                        <span
                          className="block h-1.5 w-6 rounded-full opacity-50"
                          style={{ background: p.ink }}
                        />
                      </span>
                    </span>
                    <span className="mt-2 flex items-center justify-between gap-1 px-0.5">
                      <span
                        className={`text-xs font-medium ${
                          active ? 'text-accent-bright' : 'text-soft group-hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </span>
                      {active && <CheckCircleIcon size={14} className="shrink-0 text-accent" />}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="border-t border-line/70 pt-4">
            <div className="text-[13px] font-medium text-ink">{t('language')}</div>
            <div className="mt-2.5 flex w-fit rounded-lg border border-line bg-canvas/50 p-0.5">
              <button
                type="button"
                onClick={() => setEnglish(false)}
                title="切换为简体中文界面"
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  !english ? 'bg-panel text-ink shadow-sm' : 'text-soft hover:text-ink'
                }`}
              >
                简体中文
              </button>
              <button
                type="button"
                onClick={() => setEnglish(true)}
                title="Switch to English"
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  english ? 'bg-panel text-ink shadow-sm' : 'text-soft hover:text-ink'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>
      </SettingsCard>

      {/* 终端背景 */}
      <SettingsCard
        title="终端背景"
        description="纹路叠加在主题自带背景上，也可上传自定义图片覆盖整个背景"
        icon={<LayersIcon size={14} />}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CYCLE_ORDER.map((id) => {
            const p = BACKGROUNDS[id]
            const active = termBg === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTermBg(id)}
                title={`使用「${p.name}」纹路`}
                className={`relative cursor-pointer rounded-xl border p-1.5 text-left transition-colors duration-150 ${
                  active
                    ? 'border-accent/60 bg-accent-dim/30 ring-2 ring-accent/20'
                    : 'border-line bg-canvas/40 hover:border-line-strong'
                }`}
              >
                <span
                  className="block h-16 w-full rounded-lg border border-line/80"
                  style={{ backgroundColor: 'var(--color-canvas)', ...bgStyle(id) }}
                />
                <span className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                  <span className="truncate text-[11px] font-medium text-soft">{p.name}</span>
                  {active && <CheckCircleIcon size={12} className="shrink-0 text-accent" />}
                </span>
              </button>
            )
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => bgUploadRef.current?.click()}
            title="上传自定义终端背景图片"
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors duration-150 ${
              termBg === 'image'
                ? 'border-accent/50 bg-accent-dim text-accent-bright'
                : 'border-line bg-canvas/40 text-soft hover:border-line-strong hover:text-ink'
            }`}
          >
            <UploadIcon size={13} />
            {termBgImage ? '更换背景图片' : '上传背景图片'}
          </button>
          {termBgImage && (
            <button
              type="button"
              onClick={resetTermBg}
              title="恢复默认终端背景"
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-canvas/40 px-3 py-1.5 text-xs text-soft transition-colors duration-150 hover:border-danger/40 hover:text-danger"
            >
              恢复默认
            </button>
          )}
          <span className="ml-auto text-[11px] text-faint">支持 JPG / PNG / WebP</span>
        </div>
        <input
          ref={bgUploadRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) {
              const reader = new FileReader()
              reader.onload = () => {
                if (typeof reader.result === 'string') setTermBgImage(reader.result)
              }
              reader.readAsDataURL(file)
            }
            e.target.value = ''
          }}
        />
      </SettingsCard>
      {/* 修改登录密码弹窗 */}
      {pwdChangeOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
            onClick={(e) => {
              if (e.target !== e.currentTarget || verifyBusy || accountBusy) return
              // 框选拖拽保护：输入框内选中文字拖到弹窗外松开时不关闭
              if (isDragSelectingInside(pwdBoxRef.current)) return
              setPwdChangeOpen(false)
            }}
            role="dialog"
            aria-modal="true"
            aria-label="修改登录密码"
          >
            <div
              ref={pwdBoxRef}
              className="w-full max-w-sm overflow-hidden rounded-xl border border-line bg-panel shadow-2xl shadow-black/50"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 pb-2 pt-5 sm:px-6 sm:pt-6">
                <h3 className="flex items-center gap-1.5 text-base font-semibold tracking-tight text-ink">
                  <ShieldIcon size={15} className="shrink-0 text-accent" /> 修改登录密码
                </h3>
                <p className="mt-1 text-sm text-soft">
                  {pwdVerified ? '已验证身份，请设置新密码。' : '为了保护账户安全，请验证当前密码。'}
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (pwdVerified) handlePassword(e)
                  else handleVerify(e)
                }}
                className="space-y-4 px-4 pt-4 sm:px-6"
              >
                {!pwdVerified ? (
                  <label className="block">
                    <span className="label">当前密码</span>
                    <div className="relative">
                      <input
                        type={showOldPwd ? 'text' : 'password'}
                        value={oldPassword}
                        onChange={(e) => setOldPassword(e.target.value)}
                        className="input pr-10"
                        autoComplete="current-password"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowOldPwd((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-faint transition-colors duration-150 hover:text-ink"
                        title={showOldPwd ? '隐藏密码' : '显示密码'}
                        aria-label={showOldPwd ? '隐藏密码' : '显示密码'}
                      >
                        {showOldPwd ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
                      </button>
                    </div>
                  </label>
                ) : (
                  <>
                    <label className="block">
                      <span className="label">新密码（至少 {MIN_PASSWORD_LEN} 位）</span>
                      <div className="relative">
                        <input
                          type={showNewPwd ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="input pr-10"
                          autoComplete="new-password"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPwd((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-faint transition-colors duration-150 hover:text-ink"
                          title={showNewPwd ? '隐藏密码' : '显示密码'}
                          aria-label={showNewPwd ? '隐藏密码' : '显示密码'}
                        >
                          {showNewPwd ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
                        </button>
                      </div>
                    </label>
                    <label className="block">
                      <span className="label">确认新密码</span>
                      <div className="relative">
                        <input
                          type={showConfirmPwd ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="input pr-10"
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPwd((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-faint transition-colors duration-150 hover:text-ink"
                          title={showConfirmPwd ? '隐藏密码' : '显示密码'}
                          aria-label={showConfirmPwd ? '隐藏密码' : '显示密码'}
                        >
                          {showConfirmPwd ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
                        </button>
                      </div>
                    </label>
                  </>
                )}
                <div className="flex justify-end gap-2 border-t border-line pb-5 pt-4 sm:pb-6">
                  <button
                    type="button"
                    onClick={() => setPwdChangeOpen(false)}
                    disabled={verifyBusy || accountBusy}
                    className="btn-ghost"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={verifyBusy || accountBusy}
                    className="btn-primary"
                  >
                    {verifyBusy || accountBusy ? (
                      <>
                        <LoaderIcon size={14} className="animate-spin" /> 处理中…
                      </>
                    ) : (
                      '确认修改'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
