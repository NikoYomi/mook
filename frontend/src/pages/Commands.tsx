import { useEffect, useMemo, useState } from 'react'
import Modal from '../components/Modal'
import CommandForm from '../components/CommandForm'
import { Toast, useToast } from '../components/Toast'
import { useCommands, type CommandItem } from '../store/commands'
import { useServers } from '../store/servers'
import {
  CommandIcon,
  PencilIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ServerIcon,
  StarIcon,
  TrashIcon,
} from '../components/icons'

export default function Commands() {
  const { commands, reload, add, update, remove } = useCommands()
  const servers = useServers((s) => s.servers)
  const loadServers = useServers((s) => s.load)
  const [query, setQuery] = useState('')
  const [hostFilter, setHostFilter] = useState('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [editMode, setEditMode] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CommandItem | null>(null)
  const [assignOpen, setAssignOpen] = useState(false)
  const [assignIds, setAssignIds] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const { toast, showToast } = useToast(2200)

  useEffect(() => {
    void loadServers()
  }, [loadServers])

  useEffect(() => {
    setLoading(true)
    void reload().finally(() => setLoading(false))
  }, [reload])

  // 删除/刷新后清理已不存在的选中项
  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev
      const ids = new Set(commands.map((c) => c.id))
      const next = new Set([...prev].filter((id) => ids.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [commands])

  const serverName = (id: number) => servers.find((s) => s.id === id)?.name

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return commands.filter((c) => {
      if (hostFilter === 'universal' && c.scope === 'hosts') return false
      if (hostFilter === 'unassigned' && !(c.scope === 'hosts' && c.serverIds.length === 0)) return false
      if (hostFilter.startsWith('srv:')) {
        const sid = Number(hostFilter.slice(4))
        if (c.scope === 'hosts' && !c.serverIds.includes(sid)) return false
      }
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        c.command.toLowerCase().includes(q) ||
        (c.category ?? '').toLowerCase().includes(q)
      )
    })
  }, [commands, query, hostFilter])

  const allSelected = filtered.length > 0 && filtered.every((c) => selected.has(c.id))

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    if (allSelected) setSelected(new Set())
    else setSelected(new Set(filtered.map((c) => c.id)))
  }

  async function handleDelete(c: CommandItem) {
    if (!window.confirm(`确定删除命令「${c.name}」吗？`)) return
    try {
      await remove(c.id)
      showToast('已删除')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败', 'err')
    }
  }

  async function batchSetUniversal() {
    if (selected.size === 0 || busy) return
    setBusy(true)
    try {
      for (const id of selected) await update(id, { scope: 'all' })
      showToast(`已将 ${selected.size} 条命令设为通用`)
      setSelected(new Set())
    } catch (err) {
      showToast(err instanceof Error ? err.message : '批量设置失败', 'err')
    } finally {
      setBusy(false)
    }
  }

  async function confirmAssign() {
    if (selected.size === 0 || busy) return
    setBusy(true)
    try {
      for (const id of selected) await update(id, { scope: 'hosts', server_ids: assignIds })
      showToast(
        assignIds.length > 0
          ? `已为 ${selected.size} 条命令分配 ${assignIds.length} 台主机`
          : `已取消 ${selected.size} 条命令的主机关联`,
      )
      setAssignOpen(false)
      setSelected(new Set())
    } catch (err) {
      showToast(err instanceof Error ? err.message : '分配主机失败', 'err')
    } finally {
      setBusy(false)
    }
  }

  async function batchDelete() {
    if (selected.size === 0 || busy) return
    if (!window.confirm(`确定删除选中的 ${selected.size} 条命令吗？此操作不可恢复。`)) return
    setBusy(true)
    try {
      for (const id of selected) await remove(id)
      showToast(`已删除 ${selected.size} 条命令`)
      setSelected(new Set())
    } catch (err) {
      showToast(err instanceof Error ? err.message : '批量删除失败', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-col gap-3 border-b border-line/70 px-4 py-3.5 sm:flex-row sm:items-end sm:justify-between sm:px-6 sm:py-4">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight text-ink">常用命令</h1>
          <p className="mt-0.5 text-xs text-soft">
            管理命令内容与适用主机{commands.length > 0 ? ` · 共 ${commands.length} 条` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={editMode ? 'btn-soft h-9 shrink-0' : 'btn-ghost shrink-0'}
            onClick={() =>
              setEditMode((v) => {
                if (v) setSelected(new Set())
                return !v
              })
            }
            title={editMode ? '退出编辑模式' : '打开编辑模式：显示勾选框与编辑 / 删除按钮'}
            aria-pressed={editMode}
          >
            <PencilIcon size={14} /> {editMode ? '完成' : '编辑'}
          </button>
          <button
            type="button"
            className="btn-ghost shrink-0"
            onClick={() => void reload()}
            disabled={loading}
            title="刷新命令列表"
          >
            <RefreshIcon size={14} className={loading ? 'animate-spin' : ''} /> 刷新
          </button>
          <button
            type="button"
            className="btn-primary shrink-0"
            onClick={() => {
              setEditing(null)
              setFormOpen(true)
            }}
            title="新建常用命令"
          >
            <PlusIcon size={15} /> 新建命令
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
            placeholder="搜索名称 / 命令 / 分类…"
            className="input h-9 w-full py-1.5 pl-9 pr-3 text-base sm:text-[13px]"
            aria-label="搜索常用命令"
          />
        </div>
        <select
          value={hostFilter}
          onChange={(e) => setHostFilter(e.target.value)}
          className="input h-9 w-auto min-w-0 flex-1 cursor-pointer py-1.5 pr-8 text-base sm:flex-none sm:text-[13px]"
          aria-label="按主机筛选"
        >
          <option value="all">全部命令</option>
          <option value="universal">通用命令</option>
          <option value="unassigned">未关联主机</option>
          {servers.map((s) => (
            <option key={s.id} value={`srv:${s.id}`}>
              {s.name} 可用
            </option>
          ))}
        </select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        {editMode && selected.size > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-accent/30 bg-accent-dim/40 px-3 py-2">
            <span className="text-xs font-medium text-accent-bright">已选 {selected.size} 项</span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className="btn-soft"
                onClick={() => void batchSetUniversal()}
                disabled={busy}
                title="将选中命令设为所有主机通用"
              >
                设为通用
              </button>
              <button
                type="button"
                className="btn-soft"
                onClick={() => {
                  setAssignIds([])
                  setAssignOpen(true)
                }}
                disabled={busy}
                title="为选中命令指定可见主机"
              >
                分配主机
              </button>
              <button
                type="button"
                className="btn-danger h-8 px-2.5"
                onClick={() => void batchDelete()}
                disabled={busy}
              >
                删除
              </button>
              <button
                type="button"
                className="btn-ghost h-8 px-2.5"
                onClick={() => setSelected(new Set())}
                disabled={busy}
              >
                取消
              </button>
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="flex h-full items-center justify-center py-6">
            <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border border-line bg-panel/60 px-6 py-12 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-dim text-accent ring-1 ring-accent/20">
                <CommandIcon size={26} />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-ink">
                  {commands.length === 0 ? '还没有常用命令' : '没有匹配的命令'}
                </p>
                <p className="mt-1.5 text-[13px] text-soft">
                  {commands.length === 0
                    ? '添加常用命令后，可在终端右侧一键运行'
                    : '换个关键词或筛选条件试试'}
                </p>
              </div>
              {commands.length === 0 && (
                <button
                  type="button"
                  className="btn-primary shrink-0"
                  onClick={() => {
                    setEditing(null)
                    setFormOpen(true)
                  }}
                >
                  <PlusIcon size={14} /> 新建命令
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {editMode && (
              <label className="flex cursor-pointer items-center gap-2 px-1 text-[12px] text-soft">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  className="shrink-0"
                />
                全选当前列表（{filtered.length} 条）
              </label>
            )}
            <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((c) => {
                const hostOnly = c.scope === 'hosts'
                const checked = selected.has(c.id)
                return (
                  <li
                    key={c.id}
                    className={`rounded-xl border bg-panel p-3.5 transition-colors duration-150 sm:p-4 ${
                      checked ? 'border-accent/50 bg-accent-dim/20' : 'border-line'
                    }`}
                  >
                    <div className={`flex items-start ${editMode ? 'gap-3' : ''}`}>
                      {editMode && (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(c.id)}
                          className="mt-1 shrink-0"
                          aria-label={`选择 ${c.name}`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {c.pinned && (
                            <StarIcon size={13} className="shrink-0 fill-accent text-accent" />
                          )}
                          <span className="truncate text-[13px] font-semibold text-ink">{c.name}</span>
                          {!hostOnly ? (
                            <span className="chip text-faint">通用</span>
                          ) : c.serverIds.length === 0 ? (
                            <span className="chip border-danger/30 bg-danger-dim text-danger">
                              未关联主机
                            </span>
                          ) : (
                            c.serverIds.map((id) => (
                              <span key={id} className="chip max-w-[10rem] truncate text-soft">
                                <ServerIcon size={10} className="shrink-0 text-faint" />
                                {serverName(id) ?? `#${id}`}
                              </span>
                            ))
                          )}
                          {c.category && <span className="chip text-faint">{c.category}</span>}
                          {(c.usageCount ?? 0) > 0 && (
                            <span className="text-[11px] text-faint">使用 {c.usageCount} 次</span>
                          )}
                        </div>
                        <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line/70 bg-canvas/60 px-2.5 py-2 font-mono text-[12px] leading-relaxed text-accent-bright/90">
                          {c.command}
                        </pre>
                      </div>
                      {editMode && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            className="icon-btn h-8 w-8"
                            title="编辑"
                            aria-label={`编辑 ${c.name}`}
                            onClick={() => {
                              setEditing(c)
                              setFormOpen(true)
                            }}
                          >
                            <PencilIcon size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn h-8 w-8 hover:text-danger"
                            title="删除"
                            aria-label={`删除 ${c.name}`}
                            onClick={() => void handleDelete(c)}
                          >
                            <TrashIcon size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>

      <CommandForm
        open={formOpen}
        editing={editing}
        onClose={() => {
          setFormOpen(false)
          setEditing(null)
        }}
        onSubmit={async (data) => {
          if (editing) await update(editing.id, data)
          else await add(data)
          setFormOpen(false)
          setEditing(null)
          showToast(editing ? '已保存修改' : '已添加命令')
        }}
      />

      <Modal
        open={assignOpen}
        title="分配主机"
        description="选中的命令将只在勾选的主机上显示；不勾选则标记为「未关联主机」"
        onClose={() => setAssignOpen(false)}
      >
        <div className="space-y-3">
          {servers.length === 0 ? (
            <p className="rounded-lg border border-line bg-panel-2 px-3 py-2.5 text-xs text-faint">
              还没有服务器，请先到「服务器」页添加。
            </p>
          ) : (
            <div className="grid max-h-60 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {servers.map((s) => {
                const checked = assignIds.includes(s.id)
                return (
                  <label
                    key={s.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[13px] transition-colors duration-150 ${
                      checked
                        ? 'border-accent/40 bg-accent-dim text-accent-bright'
                        : 'border-line bg-panel-2 text-soft hover:border-line-strong hover:text-ink'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAssignIds((prev) =>
                          prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id],
                        )
                      }
                      className="shrink-0"
                    />
                    <ServerIcon size={13} className="shrink-0 opacity-70" />
                    <span className="truncate">{s.name}</span>
                  </label>
                )
              })}
            </div>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-3">
            <span className="text-[11px] text-faint">
              已选 {selected.size} 条命令 · {assignIds.length} 台主机
            </span>
            <div className="flex gap-2">
              <button type="button" className="btn-ghost" onClick={() => setAssignOpen(false)} disabled={busy}>
                取消
              </button>
              <button type="button" className="btn-primary" onClick={() => void confirmAssign()} disabled={busy}>
                {busy ? '保存中…' : '确定'}
              </button>
            </div>
          </div>
        </div>
      </Modal>

      <Toast toast={toast} />
    </div>
  )
}
