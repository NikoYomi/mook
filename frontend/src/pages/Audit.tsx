import type { ComponentType } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type AuditLogEntry } from '../api/client'
import { useServers } from '../store/servers'
import { formatDateTimeSeconds } from '../utils/command'
import { Skeleton } from '../components/Toast'
import {
  ActivityIcon,
  CommandIcon,
  FileTextIcon,
  FolderOpenIcon,
  HistoryIcon,
  KeyIcon,
  PencilIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ServerIcon,
  TrashIcon,
  UploadIcon,
} from '../components/icons'
import type { IconProps } from '../components/icons'

const PAGE_SIZE = 50

const ACTION_META: Record<string, { label: string; icon: ComponentType<IconProps> }> = {
  exec: { label: '执行命令', icon: CommandIcon },
  'files.list': { label: '列出目录', icon: FolderOpenIcon },
  'files.read': { label: '读取文件', icon: FileTextIcon },
  'files.write': { label: '写入文件', icon: UploadIcon },
  'servers.inspect': { label: '查看服务器', icon: ActivityIcon },
  'servers.create': { label: '创建服务器', icon: PlusIcon },
  'servers.update': { label: '更新服务器', icon: PencilIcon },
  'servers.delete': { label: '删除服务器', icon: TrashIcon },
  'commands.create': { label: '新增常用命令', icon: CommandIcon },
  'commands.update': { label: '更新常用命令', icon: CommandIcon },
  'commands.delete': { label: '删除常用命令', icon: TrashIcon },
  'commands.use': { label: '使用常用命令', icon: CommandIcon },
}

export default function Audit() {
  const servers = useServers((s) => s.servers)
  const loadServers = useServers((s) => s.load)
  const [entries, setEntries] = useState<AuditLogEntry[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [action, setAction] = useState('')
  const [serverId, setServerId] = useState('')
  const seqRef = useRef(0)

  useEffect(() => {
    loadServers()
  }, [loadServers])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [query])

  const fetchPage = useCallback(
    async (offset: number, append: boolean) => {
      const seq = ++seqRef.current
      if (append) setLoadingMore(true)
      else setLoading(true)
      setError('')
      try {
        const res = await api.listAudit({
          limit: PAGE_SIZE,
          offset,
          action: action || undefined,
          server_id: serverId ? Number(serverId) : undefined,
          q: debouncedQuery || undefined,
        })
        if (seq !== seqRef.current) return
        setTotal(res.total)
        setEntries((prev) => (append ? [...prev, ...res.entries] : res.entries))
      } catch (err) {
        if (seq !== seqRef.current) return
        setError(err instanceof Error ? err.message : '读取审计日志失败')
      } finally {
        if (seq === seqRef.current) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [action, serverId, debouncedQuery],
  )

  useEffect(() => {
    void fetchPage(0, false)
  }, [fetchPage])

  async function handleClear() {
    if (!window.confirm('确定清空全部审计日志吗？此操作不可恢复。')) return
    setClearing(true)
    try {
      await api.clearAudit()
      setEntries([])
      setTotal(0)
    } catch (err) {
      setError(err instanceof Error ? err.message : '清空审计日志失败')
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-col gap-3 border-b border-line/70 px-4 py-3.5 sm:flex-row sm:items-end sm:justify-between sm:px-6 sm:py-4">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight text-ink">审计日志</h1>
          <p className="mt-0.5 text-xs text-soft">
            Agent 通过访问密钥对服务器执行的操作记录{total > 0 ? ` · 共 ${total} 条` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-ghost shrink-0"
            onClick={() => void fetchPage(0, false)}
            disabled={loading}
            title="刷新审计日志"
          >
            <RefreshIcon size={14} className={loading ? 'animate-spin' : ''} /> 刷新
          </button>
          <button
            type="button"
            className="btn-danger shrink-0"
            onClick={() => void handleClear()}
            disabled={clearing || total === 0}
            title="清空全部审计日志"
          >
            <TrashIcon size={14} /> 清空
          </button>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line/70 px-4 py-2.5 sm:px-6">
        <div className="relative w-full min-w-0 sm:w-auto sm:max-w-xs sm:flex-1">
          <SearchIcon
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索命令 / 路径 / 服务器 / 密钥…"
            className="input h-9 w-full py-1.5 pl-9 pr-3 text-base sm:text-[13px]"
            aria-label="搜索审计日志"
          />
        </div>
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="input h-9 w-auto min-w-0 flex-1 cursor-pointer py-1.5 pr-8 text-base sm:flex-none sm:text-[13px]"
          aria-label="按操作类型筛选"
        >
          <option value="">全部操作</option>
          <option value="exec">执行命令</option>
          <option value="files.">文件操作</option>
          <option value="servers.">服务器管理</option>
          <option value="commands.">常用命令</option>
        </select>
        <select
          value={serverId}
          onChange={(e) => setServerId(e.target.value)}
          className="input h-9 w-auto min-w-0 flex-1 cursor-pointer py-1.5 pr-8 text-base sm:flex-none sm:text-[13px]"
          aria-label="按服务器筛选"
        >
          <option value="">全部服务器</option>
          {servers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        {error && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-danger/25 bg-danger-dim px-3 py-2 text-xs text-danger">
            <span className="min-w-0 break-all">{error}</span>
            <button
              type="button"
              onClick={() => void fetchPage(0, false)}
              className="shrink-0 cursor-pointer font-medium hover:underline"
            >
              重试
            </button>
          </div>
        )}

        {loading && entries.length === 0 ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="flex h-full items-center justify-center py-6">
            <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border border-line bg-panel/60 px-6 py-12 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-dim text-accent ring-1 ring-accent/20">
                <HistoryIcon size={26} />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-ink">暂无审计记录</p>
                <p className="mt-1.5 text-[13px] text-soft">
                  Agent 通过访问密钥执行操作后，会在这里留下记录
                </p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <ul className="space-y-2.5">
              {entries.map((e) => {
                const meta = ACTION_META[e.action] ?? { label: e.action, icon: HistoryIcon }
                const Icon = meta.icon
                const ok = e.status === 'ok'
                return (
                  <li key={e.id} className="rounded-xl border border-line bg-panel p-3.5 sm:p-4">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            ok ? 'bg-accent-dim text-accent' : 'bg-danger-dim text-danger'
                          }`}
                        >
                          <Icon size={15} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[13px] font-semibold text-ink">{meta.label}</span>
                            <span
                              className={`chip ${
                                ok
                                  ? 'border-accent/25 bg-accent-dim text-accent-bright'
                                  : 'border-danger/25 bg-danger-dim text-danger'
                              }`}
                            >
                              {ok ? '成功' : '失败'}
                            </span>
                            {e.server_name && (
                              <span className="chip max-w-full truncate" title={e.server_name}>
                                <ServerIcon size={11} className="shrink-0 text-faint" />{' '}
                                {e.server_name}
                              </span>
                            )}
                            <span
                              className="chip max-w-full truncate"
                              title={`${e.key_name || `密钥 #${e.key_id}`}（${e.key_prefix}…）`}
                            >
                              <KeyIcon size={11} className="shrink-0 text-faint" />{' '}
                              {e.key_name || `密钥 #${e.key_id}`}
                            </span>
                          </div>
                          {e.detail && (
                            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line/70 bg-canvas/60 px-2.5 py-2 font-mono text-[12px] leading-relaxed text-soft">
                              {e.detail}
                            </pre>
                          )}
                          {e.error && (
                            <p className="mt-1.5 break-words text-[11px] text-danger">{e.error}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 pl-11 text-[11px] text-faint sm:flex-col sm:items-end sm:gap-1 sm:pl-0">
                        <span className="font-mono text-soft">
                          {formatDateTimeSeconds(e.created_at)}
                        </span>
                        {e.duration_ms > 0 && (
                          <span className="font-mono">{e.duration_ms} ms</span>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
            {entries.length < total && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => void fetchPage(entries.length, true)}
                  disabled={loadingMore}
                >
                  {loadingMore ? '加载中…' : `加载更多（剩余 ${total - entries.length} 条）`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
