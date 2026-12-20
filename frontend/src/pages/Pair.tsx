import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, type ApiKeyScopeDef, type PairRequestInfo } from '../api/client'
import { withBase } from '../api/base'
import { Toast, useToast } from '../components/Toast'
import { APP_VERSION } from '../version'
import {
  AlertIcon,
  CheckCircleIcon,
  KeyIcon,
  LoaderIcon,
  ShieldIcon,
  TerminalIcon,
} from '../components/icons'

const EXPIRY_OPTIONS = [
  { days: 7, label: '7 天' },
  { days: 30, label: '30 天（推荐）' },
  { days: 90, label: '90 天' },
  { days: 365, label: '1 年' },
  { days: 0, label: '永不过期' },
]

const FALLBACK_SCOPES: ApiKeyScopeDef[] = [
  { key: 'servers:read', label: '查看服务器', description: '列出、查看已托管的服务器与实时状态', dangerous: false },
  { key: 'servers:write', label: '管理服务器', description: '新增、修改、删除服务器', dangerous: false },
  { key: 'servers:exec', label: '远程执行', description: '在服务器上执行任意命令、读写文件', dangerous: true },
  { key: 'commands:read', label: '查看常用命令', description: '列出、查看你保存的常用命令', dangerous: false },
  { key: 'commands:write', label: '管理常用命令', description: '新增、修改、删除常用命令', dangerous: false },
]

type Phase = 'loading' | 'form' | 'submitting' | 'approved' | 'denied' | 'error'

export default function Pair() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const code = (params.get('code') ?? '').trim()
  const { toast, showToast } = useToast(2400)

  const [phase, setPhase] = useState<Phase>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  const [req, setReq] = useState<PairRequestInfo | null>(null)
  const [scopes, setScopes] = useState<ApiKeyScopeDef[]>(FALLBACK_SCOPES)
  const [selected, setSelected] = useState<string[]>([])
  const [name, setName] = useState('')
  const [days, setDays] = useState(30)
  const [approvedKey, setApprovedKey] = useState<{ name: string; prefix: string; expires_at?: string } | null>(null)

  useEffect(() => {
    if (!code) {
      setPhase('error')
      setErrorMsg('缺少授权码，请从 DeepSeek Harness 插件重新发起接入')
      return
    }
    let alive = true
    Promise.all([
      api.getPairRequest(code),
      api.listKeyScopes().catch(() => FALLBACK_SCOPES),
    ])
      .then(([info, defs]) => {
        if (!alive) return
        setReq(info)
        setScopes(defs && defs.length > 0 ? defs : FALLBACK_SCOPES)
        setSelected(info.scopes)
        setName(info.client_name || 'Agent')
        if (info.status !== 'pending') {
          setPhase(info.status === 'denied' ? 'denied' : 'error')
          if (info.status !== 'denied') setErrorMsg('该接入请求已处理或已过期')
          return
        }
        setPhase('form')
      })
      .catch((err) => {
        if (!alive) return
        setPhase('error')
        setErrorMsg(err instanceof Error ? err.message : '读取接入请求失败')
      })
    return () => {
      alive = false
    }
  }, [code])

  const scopeDefs = useMemo(() => {
    const byKey = new Map(scopes.map((s) => [s.key, s]))
    // 请求里出现的未知 scope 也展示出来，避免静默丢失
    for (const key of req?.scopes ?? []) {
      if (!byKey.has(key)) {
        byKey.set(key, { key, label: key, description: '', dangerous: false })
      }
    }
    return Array.from(byKey.values())
  }, [scopes, req])

  function toggleScope(key: string) {
    setSelected((prev) => (prev.includes(key) ? prev.filter((s) => s !== key) : [...prev, key]))
  }

  async function handleApprove() {
    if (!code) return
    if (selected.length === 0) {
      showToast('请至少选择一项权限', 'err')
      return
    }
    if (!name.trim()) {
      showToast('请填写密钥名称', 'err')
      return
    }
    setPhase('submitting')
    try {
      const res = await api.approvePair(code, {
        name: name.trim(),
        scopes: selected,
        expires_in_days: days,
      })
      setApprovedKey({ name: res.key.name, prefix: res.key.prefix, expires_at: res.key.expires_at })
      setPhase('approved')
    } catch (err) {
      setPhase('form')
      showToast(err instanceof Error ? err.message : '授权失败', 'err')
    }
  }

  async function handleDeny() {
    if (!code) return
    setPhase('submitting')
    try {
      await api.denyPair(code)
      setPhase('denied')
    } catch (err) {
      setPhase('form')
      showToast(err instanceof Error ? err.message : '操作失败', 'err')
    }
  }

  return (
    <div className="relative z-10 flex h-full flex-col overflow-x-hidden overflow-y-auto bg-app">
      <div className="bg-decor pointer-events-none fixed inset-0" aria-hidden="true">
        <div className="absolute left-1/2 top-[-260px] h-[520px] w-[820px] max-w-[120vw] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage: 'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)',
            backgroundSize: '24px 24px',
          }}
        />
      </div>

      <div className="relative flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-lg">
          <div className="mb-6 flex flex-col items-center gap-3 text-center">
            <img
              src={withBase('/icon.png')}
              alt="Mook"
              className="h-14 w-14 rounded-2xl object-cover shadow-xl shadow-accent/15 ring-1 ring-line"
            />
            <div>
              <h1 className="font-display text-xl font-semibold tracking-tight text-ink">
                授权 Agent 接入 Mook
              </h1>
              <p className="mt-1 text-xs text-soft">
                批准后插件会自动获取访问密钥，无需手动复制
              </p>
            </div>
          </div>

          <div className="card p-5 shadow-2xl shadow-black/20 sm:p-6">
            {phase === 'loading' && (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-soft">
                <LoaderIcon size={16} className="animate-spin text-accent" /> 正在读取接入请求…
              </div>
            )}

            {phase === 'error' && (
              <div className="space-y-4 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-dim text-danger">
                  <AlertIcon size={22} />
                </span>
                <div>
                  <p className="text-sm font-medium text-ink">无法处理该接入请求</p>
                  <p className="mt-1 break-all text-xs text-soft">{errorMsg}</p>
                </div>
                <button className="btn-primary" onClick={() => navigate('/')}>
                  返回首页
                </button>
              </div>
            )}

            {phase === 'denied' && (
              <div className="space-y-4 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-panel-2 text-faint">
                  <ShieldIcon size={22} />
                </span>
                <div>
                  <p className="text-sm font-medium text-ink">已拒绝该接入请求</p>
                  <p className="mt-1 text-xs text-soft">插件端会显示「已拒绝」，可重新发起接入</p>
                </div>
                <button className="btn-ghost" onClick={() => navigate('/')}>
                  返回首页
                </button>
              </div>
            )}

            {phase === 'approved' && (
              <div className="space-y-4 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-dim text-accent ring-1 ring-accent/20">
                  <CheckCircleIcon size={24} />
                </span>
                <div>
                  <p className="text-sm font-medium text-ink">已授权接入</p>
                  <p className="mt-1 text-xs leading-relaxed text-soft">
                    请返回 DeepSeek Harness 完成连接（插件会自动领取密钥，无需手动复制）。
                  </p>
                </div>
                {approvedKey && (
                  <div className="space-y-1.5 rounded-xl border border-line bg-panel-2/60 px-4 py-3 text-left text-xs text-soft">
                    <div className="flex justify-between gap-3">
                      <span className="text-faint">密钥名称</span>
                      <span className="truncate font-medium text-ink">{approvedKey.name}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-faint">密钥前缀</span>
                      <span className="font-mono text-ink">{approvedKey.prefix}…</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-faint">有效期</span>
                      <span className="text-ink">
                        {approvedKey.expires_at ? `至 ${approvedKey.expires_at.slice(0, 10)}` : '永不过期'}
                      </span>
                    </div>
                  </div>
                )}
                <button className="btn-primary" onClick={() => navigate('/')}>
                  完成
                </button>
              </div>
            )}

            {(phase === 'form' || phase === 'submitting') && req && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-xl border border-accent/25 bg-accent-dim/50 px-4 py-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
                    <TerminalIcon size={16} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-ink">
                      「{req.client_name}」请求接入
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-soft">
                      请确认这是你正在使用的客户端，并核对下面的权限与有效期。请求将在{' '}
                      {req.expires_in > 0 ? `${Math.ceil(req.expires_in / 60)} 分钟` : '几分钟'}内有效。
                    </p>
                  </div>
                </div>

                <label className="block">
                  <span className="label">密钥名称</span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="input"
                    maxLength={64}
                    placeholder="例如：DeepSeek Harness"
                    disabled={phase === 'submitting'}
                  />
                </label>

                <div>
                  <span className="label">授予权限（可调整）</span>
                  <div className="space-y-1.5">
                    {scopeDefs.map((def) => {
                      const checked = selected.includes(def.key)
                      return (
                        <label
                          key={def.key}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors duration-150 ${
                            checked
                              ? def.dangerous
                                ? 'border-danger/40 bg-danger-dim'
                                : 'border-accent/30 bg-accent-dim'
                              : 'border-line bg-panel-2 hover:border-line-strong'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleScope(def.key)}
                            disabled={phase === 'submitting'}
                            className="mt-0.5 shrink-0"
                          />
                          <span className="min-w-0">
                            <span
                              className={`flex items-center gap-1.5 text-[13px] font-medium ${
                                def.dangerous ? 'text-danger' : 'text-ink'
                              }`}
                            >
                              {def.label}
                              <span className="font-mono text-[10px] font-normal text-faint">{def.key}</span>
                              {def.dangerous && <AlertIcon size={12} className="shrink-0" />}
                            </span>
                            {def.description && (
                              <span className="mt-0.5 block text-[11px] text-soft">{def.description}</span>
                            )}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>

                <label className="block">
                  <span className="label">密钥有效期</span>
                  <select
                    value={days}
                    onChange={(e) => setDays(Number(e.target.value))}
                    disabled={phase === 'submitting'}
                    className="input cursor-pointer"
                  >
                    {EXPIRY_OPTIONS.map((o) => (
                      <option key={o.days} value={o.days}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1 block text-[11px] text-faint">
                    到期后密钥自动失效；可随时在「设置 → 访问密钥」中撤销
                  </span>
                </label>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/70 pt-4">
                  <button
                    type="button"
                    className="btn-ghost hover:border-danger/40 hover:bg-danger-dim hover:text-danger"
                    onClick={() => void handleDeny()}
                    disabled={phase === 'submitting'}
                  >
                    拒绝
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void handleApprove()}
                    disabled={phase === 'submitting'}
                  >
                    {phase === 'submitting' ? (
                      <>
                        <LoaderIcon size={14} className="animate-spin" /> 处理中…
                      </>
                    ) : (
                      <>
                        <KeyIcon size={14} /> 允许接入
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-faint">
            <ShieldIcon size={13} />
            仅已登录的 Mook 管理员可以批准接入请求
          </p>
        </div>
      </div>

      <p className="relative shrink-0 pb-5 text-center text-[11px] text-faint">
        Mook v{APP_VERSION}
      </p>
      <Toast toast={toast} />
    </div>
  )
}
