import type { FormEvent } from 'react'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { withBase } from '../api/base'
import { useAuth } from '../store/auth'
import { useI18n } from '../utils/i18n'
import { MIN_PASSWORD_LEN } from '../utils/password'
import { EyeIcon, EyeOffIcon, LoaderIcon, LockIcon, ShieldIcon } from '../components/icons'
import { Toast, useToast } from '../components/Toast'
import { APP_VERSION } from '../version'

export default function Login() {
  const t = useI18n()
  const { loading, setupRequired, init, login, setup, user } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const { toast, showToast } = useToast(2000)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    if (!user) init()
  }, [user, init])

  useEffect(() => {
    if (!user) return
    // 登录后回到原本要访问的页面（例如插件授权页 /pair?code=…）
    const from = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from
    const target =
      from && from.pathname && from.pathname !== '/login'
        ? from.pathname + (from.search ?? '')
        : '/'
    navigate(target, { replace: true })
  }, [user, navigate, location.state])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (setupRequired && password !== confirm) {
      showToast('两次输入的密码不一致', 'err')
      return
    }
    if (setupRequired && password.length < MIN_PASSWORD_LEN) {
      showToast(`密码至少 ${MIN_PASSWORD_LEN} 位`, 'err')
      return
    }
    setBusy(true)
    try {
      if (setupRequired) await setup(password)
      else await login(password)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '操作失败', 'err')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="relative z-10 flex h-full items-center justify-center bg-app">
        <div className="flex flex-col items-center gap-3">
          <LoaderIcon size={22} className="animate-spin text-accent" />
          <span className="text-sm text-soft">正在加载…</span>
        </div>
      </div>
    )
  }

  return (
    <div className="relative z-10 flex h-full flex-col overflow-x-hidden overflow-y-auto bg-app">
      {/* 背景装饰 */}
      <div className="bg-decor pointer-events-none fixed inset-0" aria-hidden="true">
        <div className="absolute left-1/2 top-[-260px] h-[520px] w-[820px] max-w-[120vw] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)',
            backgroundSize: '24px 24px',
          }}
        />
      </div>

      <div className="relative flex flex-1 items-center justify-center px-4 py-6 sm:py-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-6 flex flex-col items-center gap-4 text-center sm:mb-8">
            <img
              src={withBase('/icon.png')}
              alt="Mook"
              className="h-16 w-16 rounded-2xl object-cover shadow-xl shadow-accent/15 ring-1 ring-line"
              title="Mook"
            />
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">Mook</h1>
              <p className="mt-1.5 text-sm text-soft">
                {setupRequired ? '首次使用 · 请设置管理员密码' : 'AI 驱动的自托管 SSH 终端'}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="card space-y-4 p-6 shadow-2xl shadow-black/20 sm:p-7"
          >
            {setupRequired && (
              <p className="rounded-lg border border-info/25 bg-info/10 px-3 py-2.5 text-center text-xs leading-relaxed text-info">
                首次使用，请设置管理员密码（至少 {MIN_PASSWORD_LEN} 位）
              </p>
            )}
            <label className="block">
              <span className="label">{setupRequired ? '设置密码' : '密码'}</span>
              <div className="relative">
                <LockIcon
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                />
                <input
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={setupRequired ? `至少 ${MIN_PASSWORD_LEN} 位` : '请输入密码'}
                  className="input py-2.5 pl-9 pr-10"
                  autoComplete={setupRequired ? 'new-password' : 'current-password'}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-faint transition-colors duration-150 hover:text-ink"
                  title={show ? '隐藏密码' : '显示密码'}
                  aria-label={show ? '隐藏密码' : '显示密码'}
                >
                  {show ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
                </button>
              </div>
            </label>

            {setupRequired && (
              <label className="block">
                <span className="label">确认密码</span>
                <div className="relative">
                  <LockIcon
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                  />
                  <input
                    type={show ? 'text' : 'password'}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="再次输入密码"
                    className="input py-2.5 pl-9"
                    autoComplete="new-password"
                  />
                </div>
              </label>
            )}

            <Toast toast={toast} />

            <button
              type="submit"
              disabled={busy}
              className="btn-primary w-full py-2.5"
              title={setupRequired ? '设置初始密码并进入系统' : '登录系统'}
            >
              {busy ? (
                <>
                  <LoaderIcon size={14} className="animate-spin" /> {t('loginLoading')}
                </>
              ) : setupRequired ? (
                '初始化并进入'
              ) : (
                t('login')
              )}
            </button>
          </form>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-faint">
            <ShieldIcon size={13} />
            会话有效期 6 小时 · 失败 5 次锁定 15 分钟
          </p>
        </div>
      </div>

      <p className="relative shrink-0 pb-5 text-center text-[11px] text-faint">
        Mook v{APP_VERSION} · © 2026 NikoYomi
      </p>
    </div>
  )
}
