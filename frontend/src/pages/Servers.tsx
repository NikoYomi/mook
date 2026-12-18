import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from '../components/Modal'
import ServerForm from '../components/ServerForm'
import { Skeleton, Toast, useToast } from '../components/Toast'
import type { Server, ServerInput } from '../api/client'
import { useServers } from '../store/servers'
import { useI18n } from '../utils/i18n'
import { formatDateTime } from '../utils/command'
import {
  ChevronDownIcon,
  GripVerticalIcon,
  HistoryIcon,
  KeyIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  ServerIcon,
  TerminalIcon,
  TrashIcon,
  XIcon,
} from '../components/icons'

export default function Servers() {
  const t = useI18n()
  const { servers, loading, load, create, update, remove, reorder } = useServers()
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Server | undefined>()
  const [busy, setBusy] = useState(false)
  const [dragId, setDragId] = useState<number | null>(null)
  const [overId, setOverId] = useState<number | null>(null)
  const { toast, showToast } = useToast(2000)
  const navigate = useNavigate()

  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return servers
    return servers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.host.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q)),
    )
  }, [servers, query])

  async function handleSubmit(data: ServerInput) {
    setBusy(true)
    try {
      if (editing) await update(editing.id, data)
      else await create(data)
      setFormOpen(false)
      setEditing(undefined)
      showToast('已保存')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败', 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(s: Server) {
    if (!window.confirm(`确定删除服务器「${s.name}」吗？`)) return
    try {
      await remove(s.id)
      showToast('已删除')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败', 'err')
    }
  }

  // 拖拽排序：把 dragId 对应服务器移动到 overId 所在位置
  async function handleDrop(target: Server) {
    if (dragId == null || dragId === target.id) {
      setDragId(null)
      setOverId(null)
      return
    }
    const ids = servers.map((s) => s.id)
    const from = ids.indexOf(dragId)
    const to = ids.indexOf(target.id)
    if (from < 0 || to < 0) {
      setDragId(null)
      setOverId(null)
      return
    }
    const next = [...ids]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setDragId(null)
    setOverId(null)
    try {
      await reorder(next)
      showToast('排序已保存')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存排序失败', 'err')
    }
  }

  // 键盘/按钮排序：把服务器上移或下移一位（拖拽之外的替代操作）
  async function moveServer(id: number, delta: number) {
    const ids = servers.map((s) => s.id)
    const from = ids.indexOf(id)
    const to = from + delta
    if (from < 0 || to < 0 || to >= ids.length) return
    const next = [...ids]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    try {
      await reorder(next)
      showToast('排序已保存')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存排序失败', 'err')
    }
  }

  const searching = query.trim().length > 0
  const openCreate = () => {
    setEditing(undefined)
    setFormOpen(true)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-col gap-3 border-b border-line/70 px-4 py-3.5 sm:flex-row sm:items-end sm:justify-between sm:px-6 sm:py-4">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight text-ink">
            {t('servers')}
          </h1>
          <p className="mt-0.5 text-xs text-soft">
            {servers.length > 0 ? `共 ${servers.length} 台服务器` : '管理你的 SSH 服务器'}
          </p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <SearchIcon
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索名称 / 地址 / 标签…"
              className="input h-9 w-full py-1.5 pl-9 pr-8 text-base sm:w-64 sm:text-[13px]"
              aria-label="搜索服务器"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-faint transition-colors hover:text-ink"
                title="清除搜索"
                aria-label="清除搜索"
              >
                <XIcon size={13} />
              </button>
            )}
          </div>
          <button className="btn-primary shrink-0" onClick={openCreate} title={t('addServer')}>
            <PlusIcon size={15} /> {t('addServer')}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="rounded-2xl border border-line bg-panel p-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-1/2" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                </div>
                <Skeleton className="mt-4 h-3 w-2/3" />
                <Skeleton className="mt-4 h-9 w-full" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-full items-center justify-center overflow-y-auto py-6">
            <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-line bg-panel/60 px-6 py-12 text-center shadow-sm shadow-black/10 sm:px-10">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent-dim text-accent ring-1 ring-accent/20">
                <ServerIcon size={26} />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-ink">
                  {servers.length === 0 ? '还没有服务器' : '没有匹配的服务器'}
                </p>
                <p className="mt-1.5 text-[13px] text-soft">
                  {servers.length === 0
                    ? '添加你的第一台服务器，开始远程管理'
                    : '换个关键词试试，或清除搜索条件'}
                </p>
              </div>
              {servers.length === 0 ? (
                <>
                  <button className="btn-primary shrink-0" onClick={openCreate} title={t('addServer')}>
                    <PlusIcon size={14} /> {t('addServer')}
                  </button>
                  <p className="text-xs text-faint">支持密码 / 私钥认证 · 凭据加密存储 · 一键连接</p>
                </>
              ) : (
                <button className="btn-ghost shrink-0" onClick={() => setQuery('')}>
                  清除搜索
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {filtered.map((s) => {
              const idx = servers.findIndex((x) => x.id === s.id)
              return (
                <div
                  key={s.id}
                  draggable={!searching}
                  onDragStart={(e) => {
                    setDragId(s.id)
                    e.dataTransfer.effectAllowed = 'move'
                  }}
                  onDragOver={(e) => {
                    if (dragId == null || dragId === s.id) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    setOverId(s.id)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    void handleDrop(s)
                  }}
                  onDragEnd={() => {
                    setDragId(null)
                    setOverId(null)
                  }}
                  className={`group flex flex-col rounded-2xl border bg-panel p-4 transition-all duration-200 ${
                    overId === s.id && dragId != null && dragId !== s.id
                      ? 'border-accent/60 ring-2 ring-accent/30'
                      : 'border-line hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lg hover:shadow-black/20'
                  } ${dragId === s.id ? 'opacity-50' : ''} ${searching ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-dim text-accent ring-1 ring-accent/15">
                        <ServerIcon size={18} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-ink">{s.name}</div>
                        <div className="truncate font-mono text-[11px] text-faint">
                          {s.username}@{s.host}:{s.port}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {!searching && (
                        <>
                          <button
                            type="button"
                            onClick={() => void moveServer(s.id, -1)}
                            disabled={idx === 0}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-faint transition-colors duration-150 hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                            title="上移"
                            aria-label={`上移 ${s.name}`}
                          >
                            <ChevronDownIcon size={14} className="rotate-180" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void moveServer(s.id, 1)}
                            disabled={idx === servers.length - 1}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-faint transition-colors duration-150 hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                            title="下移"
                            aria-label={`下移 ${s.name}`}
                          >
                            <ChevronDownIcon size={14} />
                          </button>
                          <span
                            className="flex h-7 w-7 shrink-0 cursor-grab items-center justify-center rounded-md text-faint transition-colors duration-150 hover:bg-panel-2 hover:text-ink active:cursor-grabbing"
                            title="按住拖动排序"
                            aria-label={`拖动排序 ${s.name}`}
                          >
                            <GripVerticalIcon size={14} />
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-xs text-faint">
                      <HistoryIcon size={12} className="shrink-0" />
                      <span className="truncate">
                        <span className={s.last_connected_at ? 'text-soft' : ''}>
                          {s.last_connected_at ? formatDateTime(s.last_connected_at) : '从未连接'}
                        </span>
                      </span>
                    </span>
                    <span
                      className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-panel-2 px-2 py-0.5 text-[11px] text-soft"
                      title={s.auth_type === 'key' ? '私钥认证' : '密码认证'}
                    >
                      {s.auth_type === 'key' ? <KeyIcon size={11} /> : <LockIcon size={11} />}
                      {s.auth_type === 'key' ? '私钥' : '密码'}
                    </span>
                  </div>

                  {s.tags.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {s.tags.map((tag) => (
                        <span key={tag} className="chip text-faint">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-auto flex gap-2 pt-4">
                    <button
                      className="btn-primary flex-1"
                      onClick={() => navigate(`/terminal/${s.id}`)}
                      title={`连接 ${s.name}`}
                    >
                      <TerminalIcon size={14} /> {t('connect')}
                    </button>
                    <button
                      className="icon-btn border border-line"
                      onClick={() => {
                        setEditing(s)
                        setFormOpen(true)
                      }}
                      title="编辑"
                      aria-label={`编辑 ${s.name}`}
                    >
                      <PencilIcon size={14} />
                    </button>
                    <button
                      className="icon-btn border border-line hover:border-danger/40 hover:bg-danger-dim hover:text-danger"
                      onClick={() => handleDelete(s)}
                      title="删除"
                      aria-label={`删除 ${s.name}`}
                    >
                      <TrashIcon size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Toast toast={toast} />

      <Modal
        open={formOpen}
        title={editing ? `编辑服务器：${editing.name}` : '添加服务器'}
        description="保存后可一键连接，凭据将加密存储在后端"
        onClose={() => {
          setFormOpen(false)
          setEditing(undefined)
        }}
      >
        <ServerForm
          initial={editing}
          submitting={busy}
          onSubmit={handleSubmit}
          onCancel={() => {
            setFormOpen(false)
            setEditing(undefined)
          }}
        />
      </Modal>
    </div>
  )
}
