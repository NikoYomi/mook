import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../../api/client'
import { useAuth } from '../../store/auth'
import { useSettings, type ThemeMode } from '../../store/settings'
import { BACKGROUNDS, CYCLE_ORDER, bgStyle } from '../../terminal/backgrounds'
import { useI18n } from '../../utils/i18n'
import { MIN_PASSWORD_LEN } from '../../utils/password'
import { isDragSelectingInside } from '../../utils/selection'
import {
  EyeIcon,
  EyeOffIcon,
  LayersIcon,
  LoaderIcon,
  SettingsIcon,
  ShieldIcon,
  UploadIcon,
  UserIcon,
} from '../../components/icons'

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
      <div className="rounded-lg border border-line bg-panel-2 p-3.5">
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
          <ShieldIcon size={14} className="text-accent" /> 账户安全
        </p>
        <div className="mt-3 space-y-3">
          <form onSubmit={handleUsername} className="space-y-2">
            <label className="block">
              <span className="label">用户名</span>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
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
                <button
                  type="submit"
                  disabled={accountBusy}
                  className="btn-primary flex-none"
                  title="保存新的用户名"
                >
                  保存用户名
                </button>
              </div>
            </label>
          </form>
          <button
            type="button"
            onClick={() => {
              setPwdChangeOpen(true)
              setPwdVerified(false)
              setOldPassword('')
              setNewPassword('')
              setConfirmPassword('')
            }}
            className="btn-danger w-full flex-none"
            title="通过弹窗验证当前密码后设置新密码"
          >
            修改登录密码
          </button>
        </div>
      </div>

      {/* 外观 */}
      <div className="rounded-lg border border-line bg-panel-2 p-3.5">
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
          <SettingsIcon size={14} className="text-accent" /> {t('appearance')}
        </p>

        <div className="mt-3">
          <span className="label">{t('theme')}</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {(
              [
                { value: 'dark', label: t('themeDark'), dot: '#0c1322' },
                { value: 'light', label: t('themeLight'), dot: '#ffffff' },
                { value: 'claude', label: 'Claude', dot: '#c96442' },
                { value: 'system', label: t('themeSystem'), dot: 'linear-gradient(90deg,#0c1322 50%,#ffffff 50%)' },
              ] as { value: ThemeMode; label: string; dot: string }[]
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTheme(opt.value)}
                title={`切换到${opt.label}主题`}
                aria-pressed={theme === opt.value}
                className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 py-2 text-[13px] transition-colors duration-150 ${
                  theme === opt.value
                    ? 'border-accent/50 bg-accent-dim text-accent-bright'
                    : 'border-line bg-canvas/40 text-soft hover:border-line-strong hover:text-ink'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-line-strong"
                  style={{ background: opt.dot }}
                  aria-hidden="true"
                />
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3.5">
          <span className="label">{t('language')}</span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setEnglish(false)}
              title="切换为简体中文界面"
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[13px] transition-colors duration-150 ${
                !english
                  ? 'border-accent/40 bg-accent-dim text-accent-bright'
                  : 'border-line bg-canvas/40 text-soft hover:border-line-strong hover:text-ink'
              }`}
            >
              简体中文
            </button>
            <button
              type="button"
              onClick={() => setEnglish(true)}
              title="Switch to English"
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[13px] transition-colors duration-150 ${
                english
                  ? 'border-accent/40 bg-accent-dim text-accent-bright'
                  : 'border-line bg-canvas/40 text-soft hover:border-line-strong hover:text-ink'
              }`}
            >
              English
            </button>
          </div>
        </div>
      </div>

      {/* 终端背景 */}
      <div className="rounded-lg border border-line bg-panel-2 p-3.5">
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
          <LayersIcon size={14} className="text-accent" /> 终端背景
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CYCLE_ORDER.map((id) => {
            const p = BACKGROUNDS[id]
            const active = termBg === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTermBg(id)}
                title={`使用「${p.name}」作为终端背景`}
                className={`cursor-pointer rounded-lg border p-1.5 transition-colors duration-150 ${
                  active
                    ? 'border-accent/50 ring-1 ring-accent/30'
                    : 'border-line hover:border-line-strong'
                }`}
              >
                <span
                  className="block h-14 w-full rounded-md border border-line"
                  style={bgStyle(id)}
                />
                <span className="mt-1.5 block truncate text-center text-[11px] text-soft">
                  {p.name}
                </span>
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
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
      </div>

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
