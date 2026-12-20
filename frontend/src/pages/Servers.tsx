import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from '../components/Modal'
import ServerForm from '../components/ServerForm'
import { Skeleton, Toast, useToast } from '../components/Toast'
import type { Server, ServerInput } from '../api/client'
import { useServers } from '../store/servers'
import { useI18n } from '../utils/i18n'
import { copyText } from '../utils/clipboard'
import { formatDateTime, formatRelativeTime } from '../utils/command'
import {
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  GripVerticalIcon,
  KeyIcon,
  LockIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  ServerIcon,
  TerminalIcon,
  TrashIcon,
  XIcon,
} from '../components/icons'

type DragState = {
  id: number
  pointerId: number
  startX: number
  startY: number
  offsetX: number
  offsetY: number
  active: boolean
  ghost: HTMLElement | null
  originalIds: number[]
  cleanup: (() => void) | null
}

export default function Servers() {
  const t = useI18n()
  const { servers, loading, load, create, update, remove, reorder } = useServers()
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Server | undefined>()
  const [busy, setBusy] = useState(false)
  const [dragId, setDragId] = useState<number | null>(null)
  const [dragPreviewIds, setDragPreviewIds] = useState<number[] | null>(null)
  const [menuOpenId, setMenuOpenId] = useState<number | null>(null)
  const [copiedId, setCopiedId] = useState<number | null>(null)
  const copyTimer = useRef<number | null>(null)
  const cardEls = useRef(new Map<number, HTMLDivElement>())
  const gridRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const previewIdsRef = useRef<number[] | null>(null)
  const offsetsBeforeRef = useRef<Map<number, { x: number; y: number }> | null>(null)
  const { toast, showToast } = useToast(2000)
  const navigate = useNavigate()

  useEffect(() => {
    load()
  }, [load])

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
      dragRef.current?.cleanup?.()
      dragRef.current?.ghost?.remove()
    },
    [],
  )

  // 拖动排序时的 FLIP 动画：根据重排前后的 offsetLeft/offsetTop 计算位移并平滑过渡
  useLayoutEffect(() => {
    if (!dragPreviewIds) return
    const before = offsetsBeforeRef.current
    if (!before) return
    offsetsBeforeRef.current = null
    cardEls.current.forEach((el, id) => {
      const b = before.get(id)
      if (!b) return
      const dx = b.x - el.offsetLeft
      const dy = b.y - el.offsetTop
      if (!dx && !dy) return
      el.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      )
    })
  }, [dragPreviewIds])

  // 点击菜单外部或按 Esc 关闭「更多操作」菜单
  useEffect(() => {
    if (menuOpenId == null) return
    const onDocClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest('[data-server-menu]')) return
      setMenuOpenId(null)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpenId(null)
    }
    document.addEventListener('click', onDocClick)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('click', onDocClick)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpenId])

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

  // 复制按钮只复制纯 IP（host），不带用户名与端口
  async function handleCopyIp(s: Server, e: ReactMouseEvent) {
    e.stopPropagation()
    const ok = await copyText(s.host)
    if (!ok) {
      showToast('复制失败，请手动复制', 'err')
      return
    }
    setCopiedId(s.id)
    if (copyTimer.current) window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopiedId(null), 1200)
    showToast(`已复制 IP：${s.host}`)
  }

  // 记录当前卡片布局位置（offset 不受 transform 动画影响），供 FLIP 动画使用
  function snapshotOffsets() {
    const m = new Map<number, { x: number; y: number }>()
    cardEls.current.forEach((el, id) => m.set(id, { x: el.offsetLeft, y: el.offsetTop }))
    return m
  }

  // 卡片最终布局位置（忽略 FLIP 动画中的 transform，保证快速拖动时落点计算稳定）
  function cardLayoutRect(el: HTMLElement) {
    const grid = gridRef.current
    if (grid && el.offsetParent === grid.offsetParent) {
      const g = grid.getBoundingClientRect()
      return {
        left: g.left + (el.offsetLeft - grid.offsetLeft),
        top: g.top + (el.offsetTop - grid.offsetTop),
        width: el.offsetWidth,
        height: el.offsetHeight,
      }
    }
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, width: r.width, height: r.height }
  }

  function beginPointerDrag(s: Server, e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (dragRef.current) return
    const cardEl = cardEls.current.get(s.id)
    if (!cardEl) return
    const rect = cardEl.getBoundingClientRect()
    e.preventDefault()
    e.stopPropagation()
    setMenuOpenId(null)
    const d: DragState = {
      id: s.id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      active: false,
      ghost: null,
      originalIds: filtered.map((x) => x.id),
      cleanup: null,
    }
    dragRef.current = d
    // 使用 window 级监听而不是 pointer capture：拖动过程中卡片会在网格中移动，
    // 带 pointer capture 的元素被 DOM 移动时浏览器会丢失捕获，导致拖不动。
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== d.pointerId) return
      movePointerDrag(d, ev.clientX, ev.clientY)
    }
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== d.pointerId) return
      d.cleanup?.()
      endPointerDrag(d)
    }
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== d.pointerId) return
      d.cleanup?.()
      cancelPointerDrag(d)
    }
    const onBlur = () => {
      d.cleanup?.()
      cancelPointerDrag(d)
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onBlur)
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      if (d.cleanup === cleanup) d.cleanup = null
    }
    d.cleanup = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', onBlur)
  }

  function movePointerDrag(d: DragState, clientX: number, clientY: number) {
    // 按下后移动超过 4px 才真正开始拖动，避免误触
    if (!d.active) {
      if (Math.hypot(clientX - d.startX, clientY - d.startY) < 4) return
      const cardEl = cardEls.current.get(d.id)
      if (!cardEl) return
      d.active = true
      document.body.style.userSelect = 'none'
      document.body.style.cursor = 'grabbing'
      const rect = cardEl.getBoundingClientRect()
      const ghost = cardEl.cloneNode(true) as HTMLElement
      ghost.removeAttribute('data-server-card')
      ghost.setAttribute('aria-hidden', 'true')
      Object.assign(ghost.style, {
        position: 'fixed',
        left: '0',
        top: '0',
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        margin: '0',
        zIndex: '60',
        pointerEvents: 'none',
        transition: 'none',
        willChange: 'transform',
        opacity: '0.97',
        transformOrigin: 'center',
        boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.55)',
        transform: `translate3d(${clientX - d.offsetX}px, ${clientY - d.offsetY}px, 0) scale(1.02)`,
      })
      document.body.appendChild(ghost)
      d.ghost = ghost
      offsetsBeforeRef.current = snapshotOffsets()
      previewIdsRef.current = d.originalIds
      setDragPreviewIds(d.originalIds)
      setDragId(d.id)
    }

    if (d.ghost) {
      d.ghost.style.transform = `translate3d(${clientX - d.offsetX}px, ${clientY - d.offsetY}px, 0) scale(1.02)`
    }

    // 根据指针位置计算落点槽位，实时重排（占位卡片会跟着移动）
    const current = previewIdsRef.current
    if (!current) return
    let slot = 0
    current.forEach((id, i) => {
      const el = cardEls.current.get(id)
      if (!el) return
      const r = cardLayoutRect(el)
      const cy = r.top + r.height / 2
      if (clientY > cy) slot = i + 1
      else if (clientY >= r.top && clientY <= r.top + r.height && clientX > r.left + r.width / 2) slot = i + 1
    })
    const from = current.indexOf(d.id)
    if (from < 0) return
    let insertAt = slot
    if (from < insertAt) insertAt -= 1
    insertAt = Math.max(0, Math.min(current.length, insertAt))
    if (insertAt === from) return
    const next = current.slice()
    next.splice(from, 1)
    next.splice(insertAt, 0, d.id)
    offsetsBeforeRef.current = snapshotOffsets()
    previewIdsRef.current = next
    setDragPreviewIds(next)
  }

  function endPointerDrag(d: DragState) {
    if (dragRef.current === d) dragRef.current = null
    if (d.ghost) d.ghost.remove()
    setDragId(null)
    if (!d.active) {
      previewIdsRef.current = null
      setDragPreviewIds(null)
      return
    }
    const finalIds = previewIdsRef.current ?? d.originalIds
    const unchanged =
      finalIds.length === d.originalIds.length && finalIds.every((id, i) => id === d.originalIds[i])
    if (unchanged) {
      previewIdsRef.current = null
      setDragPreviewIds(null)
      return
    }
    void (async () => {
      try {
        await reorder(finalIds)
        showToast('排序已保存')
      } catch (err) {
        showToast(err instanceof Error ? err.message : '保存排序失败', 'err')
      } finally {
        previewIdsRef.current = null
        setDragPreviewIds(null)
      }
    })()
  }

  function cancelPointerDrag(d: DragState) {
    if (dragRef.current === d) dragRef.current = null
    if (d.ghost) d.ghost.remove()
    previewIdsRef.current = null
    setDragId(null)
    setDragPreviewIds(null)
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
  const orderedServers = dragPreviewIds
    ? dragPreviewIds
        .map((id) => filtered.find((s) => s.id === id))
        .filter((s): s is Server => Boolean(s))
    : filtered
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
              <div key={i} className="flex flex-col justify-between rounded-2xl border border-line bg-panel p-4">
                <div className="flex items-start gap-3">
                  <Skeleton className="h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-1/2" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line/70 pt-3">
                  <Skeleton className="h-3 w-2/5" />
                  <Skeleton className="h-8 w-16 rounded-lg" />
                </div>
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
          <div
            ref={gridRef}
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
          >
            {orderedServers.map((s) => {
              const idx = servers.findIndex((x) => x.id === s.id)
              const menuOpen = menuOpenId === s.id
              const isDragged = dragId === s.id
              const isDragging = dragId != null
              return (
                <div
                  key={s.id}
                  data-server-card
                  ref={(el) => {
                    if (el) cardEls.current.set(s.id, el)
                    else cardEls.current.delete(s.id)
                  }}
                  className={`group relative flex flex-col justify-between rounded-2xl border bg-panel p-4 transition-all duration-200 ${
                    isDragged
                      ? 'border-2 border-dashed border-accent/50 bg-accent/5 shadow-none'
                      : isDragging
                        ? 'border-line'
                        : 'border-line hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lg hover:shadow-black/20'
                  } ${menuOpen ? 'z-30' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`flex min-w-0 items-center gap-3 ${isDragged ? 'invisible' : ''}`}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-dim text-accent ring-1 ring-accent/15">
                        <ServerIcon size={18} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-ink">{s.name}</div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span
                            className="truncate font-mono text-[11px] text-soft"
                            title={`${s.username}@${s.host}:${s.port}`}
                          >
                            {s.username}@{s.host}:{s.port}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => void handleCopyIp(s, e)}
                            className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-faint opacity-100 transition-all duration-150 hover:bg-raise hover:text-accent md:pointer-events-none md:opacity-0 md:group-focus-within:pointer-events-auto md:group-focus-within:opacity-100 md:group-hover:pointer-events-auto md:group-hover:opacity-100"
                            title="复制 IP 地址"
                            aria-label={`复制 IP ${s.host}`}
                          >
                            {copiedId === s.id ? (
                              <CheckIcon size={12} className="text-accent" />
                            ) : (
                              <CopyIcon size={12} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 桌面端 hover / 键盘聚焦时浮现；触屏设备常驻显示 */}
                    <div
                      className={`flex shrink-0 items-center gap-0.5 transition-opacity duration-200 ${
                        isDragged
                          ? 'pointer-events-auto opacity-0'
                          : isDragging
                            ? 'pointer-events-none opacity-0'
                            : 'opacity-100 md:pointer-events-none md:opacity-0 md:group-focus-within:pointer-events-auto md:group-focus-within:opacity-100 md:group-hover:pointer-events-auto md:group-hover:opacity-100'
                      }`}
                    >
                      {!searching && (
                        <span
                          onPointerDown={(e) => beginPointerDrag(s, e)}
                          className="flex h-7 w-7 touch-none cursor-grab select-none items-center justify-center rounded-lg text-faint transition-colors duration-150 hover:bg-raise hover:text-ink active:cursor-grabbing"
                          title="按住拖动排序"
                          aria-label={`拖动排序 ${s.name}`}
                        >
                          <GripVerticalIcon size={14} />
                        </span>
                      )}
                      <div className="relative" data-server-menu>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setMenuOpenId(menuOpen ? null : s.id)
                          }}
                          className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 hover:bg-raise hover:text-ink ${
                            menuOpen ? 'bg-raise text-ink' : 'text-faint'
                          }`}
                          title="更多操作"
                          aria-label={`更多操作 ${s.name}`}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                        >
                          <MoreHorizontalIcon size={15} />
                        </button>
                        {menuOpen && (
                          <div
                            role="menu"
                            className="absolute right-0 top-8 z-30 w-36 rounded-xl border border-line bg-panel p-1 shadow-2xl shadow-black/40"
                          >
                            {!searching && (
                              <>
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={idx === 0}
                                  onClick={() => {
                                    setMenuOpenId(null)
                                    void moveServer(s.id, -1)
                                  }}
                                  className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-xs text-soft transition-colors duration-150 hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-soft"
                                >
                                  <ChevronDownIcon size={13} className="rotate-180" /> 上移
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={idx === servers.length - 1}
                                  onClick={() => {
                                    setMenuOpenId(null)
                                    void moveServer(s.id, 1)
                                  }}
                                  className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-xs text-soft transition-colors duration-150 hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-soft"
                                >
                                  <ChevronDownIcon size={13} /> 下移
                                </button>
                                <div className="my-1 border-t border-line" />
                              </>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuOpenId(null)
                                setEditing(s)
                                setFormOpen(true)
                              }}
                              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-xs text-soft transition-colors duration-150 hover:bg-panel-2 hover:text-ink"
                            >
                              <PencilIcon size={13} /> 编辑
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuOpenId(null)
                                void handleDelete(s)
                              }}
                              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-xs text-soft transition-colors duration-150 hover:bg-danger-dim hover:text-danger"
                            >
                              <TrashIcon size={13} /> 删除
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`mt-5 flex items-center justify-between gap-3 border-t border-line/70 pt-3 ${
                      isDragged ? 'invisible' : ''
                    }`}
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                      {s.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-accent-dim px-2 py-0.5 font-medium text-accent-bright ring-1 ring-accent/20"
                        >
                          {tag}
                        </span>
                      ))}
                      <span
                        className="inline-flex items-center gap-1 text-soft"
                        title={s.auth_type === 'key' ? '私钥认证' : '密码认证'}
                      >
                        {s.auth_type === 'key' ? (
                          <KeyIcon size={11} className="text-faint" />
                        ) : (
                          <LockIcon size={11} className="text-faint" />
                        )}
                        {s.auth_type === 'key' ? '私钥' : '密码'}
                      </span>
                      <span className="text-faint/60">·</span>
                      <span
                        className={`truncate ${s.last_connected_at ? 'text-faint' : 'text-faint/70'}`}
                        title={
                          s.last_connected_at
                            ? `最近连接：${formatDateTime(s.last_connected_at)}`
                            : '从未连接'
                        }
                      >
                        {s.last_connected_at ? formatRelativeTime(s.last_connected_at) : '从未连接'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/terminal/${s.id}`)}
                      title={`连接 ${s.name}`}
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink shadow-sm shadow-accent/25 transition-all duration-150 hover:bg-accent-bright active:scale-95"
                    >
                      <TerminalIcon size={13} /> {t('connect')}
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
