import { useEffect, useMemo, useState } from 'react'
import Modal from '../components/Modal'
import CommandFormModal, { ScopeField } from '../components/CommandForm'
import { useCommands, type CommandItem, type CommandScope } from '../store/commands'
import { useServers } from '../store/servers'
import {
  AlertIcon,
  CommandIcon,
  GlobeIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  ServerIcon,
  StarIcon,
  TrashIcon,
} from '../components/icons'

// 主机筛选：all 全部 | global 仅通用 | orphan 指定主机但已无关联 | 数字 = 某台主机可用
type HostFilter = 'all' | 'global' | 'orphan' | number

/** 常用命令集中管理页：查看全部命令、按主机筛选、批量调整适用范围 / 删除 */
export default function Commands() {
  const { commands, add, update, remove, removeMany, setScopeMany, togglePin } = useCommands()
  const servers = useServers((s) => s.servers)
  const loadServers = useServers((s) => s.load)

  const [query, setQuery] = useState('')
  const [hostFilter, setHostFilter] = useState<HostFilter>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CommandItem | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null)
  // 批量调整适用范围弹窗
  const [scopeOpen, setScopeOpen] = useState(false)
  const [bulkScope, setBulkScope] = useState<CommandScope>('global')
  const [bulkServerIds, setBulkServerIds] = useState<number[]>([])
  const [bulkError, setBulkError] = useState('')

  useEffect(() => {
    void loadServers()
  }, [loadServers])

  const serverName = useMemo(() => {
    const m = new Map<number, string>()
    servers.forEach((s) => m.set(s.id, s.name))
    return m
  }, [servers])

  // 主机被删除后，命令可能残留已不存在的主机 id；展示时只认仍存在的主机
  const liveIds = (c: CommandItem) => c.serverIds.filter((id) => serverName.has(id))
  const isOrphan = (c: CommandItem) => c.scope === 'hosts' && liveIds(c).length === 0
  const orphanCount = commands.filter(isOrphan).length

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return commands.filter((c) => {
      if (hostFilter === 'global' && c.scope !== 'global') return false
      if (hostFilter === 'orphan' && !isOrphan(c)) return false
      if (typeof hostFilter === 'number' && c.scope === 'hosts' && !c.serverIds.includes(hostFilter)) {
        return false
      }
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        c.command.toLowerCase().includes(q) ||
        (c.category ?? '').toLowerCase().includes(q)
      )
    })
    // isOrphan 依赖 serverName
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commands, query, hostFilter, serverName])

  // 只保留仍在列表中的勾选项（命令被删除 / 被筛掉后自动失效）
  const visibleSelected = filtered.filter((c) => selected.has(c.id)).map((c) => c.id)
  const allChecked = filtered.length > 0 && visibleSelected.length === filtered.length

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(filtered.map((c) => c.id)))
  }

  function openBulkScope() {
    setBulkScope('hosts')
    setBulkServerIds(typeof hostFilter === 'number' ? [hostFilter] : [])
    setBulkError('')
    setScopeOpen(true)
  }

  function applyBulkScope() {
    if (bulkScope === 'hosts' && bulkServerIds.length === 0) {
      setBulkError('请至少勾选一台主机，或把适用范围改为「通用」')
      return
    }
    setScopeMany(visibleSelected, bulkScope, bulkScope === 'hosts' ? bulkServerIds : [])
    setScopeOpen(false)
    setSelected(new Set())
  }

  function doDelete() {
    if (!confirmDelete) return
    if (confirmDelete.length === 1) remove(confirmDelete[0])
    else removeMany(confirmDelete)
    setSelected((prev) => {
      const next = new Set(prev)
      confirmDelete.forEach((id) => next.delete(id))
      return next
    })
    setConfirmDelete(null)
  }

  const filterValue = String(hostFilter)

  return (
    <div className="flex h-full flex-col bg-canvas">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex items-baseline gap-2">
          <h1 className="text-[15px] font-semibold text-ink">常用命令</h1>
          <span className="text-xs text-faint">
            <span className="font-mono text-soft">{commands.length}</span> 条
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <SearchIcon
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索名称 / 命令 / 分类"
              className="input py-1.5 pl-8 text-[13px]"
              aria-label="搜索常用命令"
            />
          </div>
          <select
            value={filterValue}
            onChange={(e) => {
              const v = e.target.value
              setHostFilter(v === 'all' || v === 'global' || v === 'orphan' ? v : Number(v))
            }}
            className="input w-44 cursor-pointer py-1.5 text-[13px]"
            aria-label="按主机筛选"
            title="按主机筛选：选择某台主机会列出它能用的全部命令（含通用）"
          >
            <option value="all">全部命令</option>
            <option value="global">仅通用命令</option>
            {servers.map((s) => (
              <option key={s.id} value={s.id}>
                主机：{s.name}
              </option>
            ))}
            {orphanCount > 0 && <option value="orphan">未关联主机（{orphanCount}）</option>}
          </select>
          <button
            className="btn-primary"
            onClick={() => {
              setEditing(null)
              setFormOpen(true)
            }}
            title="添加常用命令"
          >
            <PlusIcon size={14} /> 添加命令
          </button>
        </div>
      </div>

      {/* 批量操作条 */}
      {visibleSelected.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-accent-dim/40 px-5 py-2 text-[13px]">
          <span className="text-soft">
            已选 <span className="font-mono text-ink">{visibleSelected.length}</span> 条
          </span>
          <button
            className="btn-ghost py-1"
            onClick={() => {
              setScopeMany(visibleSelected, 'global', [])
              setSelected(new Set())
            }}
            title="把选中的命令改为所有主机可用"
          >
            <GlobeIcon size={13} /> 设为通用
          </button>
          <button className="btn-ghost py-1" onClick={openBulkScope} title="把选中的命令分配给指定主机">
            <ServerIcon size={13} /> 分配主机…
          </button>
          <button
            className="btn-danger py-1"
            onClick={() => setConfirmDelete(visibleSelected)}
            title="删除选中的命令"
          >
            <TrashIcon size={13} /> 删除
          </button>
          <button
            className="ml-auto cursor-pointer text-[12px] text-faint hover:text-ink"
            onClick={() => setSelected(new Set())}
          >
            取消选择
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-5">
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-panel-2 text-faint">
              <CommandIcon size={26} />
            </span>
            <p className="text-sm text-soft">
              {commands.length === 0 ? '还没有常用命令' : '没有匹配的命令'}
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-line bg-panel">
            <table className="w-full table-fixed text-left text-[13px]">
              <thead className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
                <tr>
                  <th className="w-10 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={toggleAll}
                      aria-label="全选当前列表"
                      className="h-3.5 w-3.5 cursor-pointer accent-[var(--color-accent)]"
                    />
                  </th>
                  <th className="w-[22%] px-2 py-2.5 font-medium">名称</th>
                  <th className="px-2 py-2.5 font-medium">命令</th>
                  <th className="w-[24%] px-2 py-2.5 font-medium">适用范围</th>
                  <th className="hidden w-16 px-2 py-2.5 text-right font-medium md:table-cell">使用</th>
                  <th className="w-28 px-3 py-2.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const ids = liveIds(c)
                  return (
                    <tr
                      key={c.id}
                      className={`border-b border-line/60 transition-colors duration-150 last:border-b-0 hover:bg-panel-2 ${
                        selected.has(c.id) ? 'bg-accent-dim/30' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 align-top">
                        <input
                          type="checkbox"
                          checked={selected.has(c.id)}
                          onChange={() => toggleOne(c.id)}
                          aria-label={`选择 ${c.name}`}
                          className="mt-0.5 h-3.5 w-3.5 cursor-pointer accent-[var(--color-accent)]"
                        />
                      </td>
                      <td className="px-2 py-2.5 align-top">
                        <div className="flex items-center gap-1.5">
                          {c.pinned && <StarIcon size={12} className="shrink-0 fill-accent text-accent" />}
                          <span className="truncate font-medium text-ink" title={c.name}>
                            {c.name}
                          </span>
                        </div>
                        {c.category && <span className="chip mt-1 py-0 text-faint">{c.category}</span>}
                      </td>
                      <td className="px-2 py-2.5 align-top">
                        <code
                          className="block truncate rounded-md border border-line/70 bg-canvas/70 px-2 py-1 font-mono text-[11px] text-accent-bright/90"
                          title={c.command}
                        >
                          {c.command}
                        </code>
                      </td>
                      <td className="px-2 py-2.5 align-top">
                        {c.scope === 'global' ? (
                          <span className="chip text-soft">
                            <GlobeIcon size={11} /> 通用
                          </span>
                        ) : ids.length === 0 ? (
                          <span
                            className="chip border-warn/30 bg-warn/10 text-warn"
                            title="关联的主机已被删除，这条命令目前不会在任何终端里显示"
                          >
                            <AlertIcon size={11} /> 未关联主机
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {ids.slice(0, 3).map((id) => (
                              <span key={id} className="chip max-w-full border-info/25 bg-info/10 text-info">
                                <ServerIcon size={10} className="shrink-0" />
                                <span className="truncate">{serverName.get(id)}</span>
                              </span>
                            ))}
                            {ids.length > 3 && (
                              <span
                                className="chip text-faint"
                                title={ids.slice(3).map((id) => serverName.get(id)).join('、')}
                              >
                                +{ids.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="hidden px-2 py-2.5 text-right align-top font-mono text-[12px] text-faint md:table-cell">
                        {c.usageCount ?? 0}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex justify-end gap-0.5">
                          <button
                            onClick={() => togglePin(c.id)}
                            className={`icon-btn h-6 w-6 ${c.pinned ? 'text-accent' : 'hover:text-accent'}`}
                            title={c.pinned ? '取消置顶' : '置顶到最前'}
                            aria-label={c.pinned ? `取消置顶 ${c.name}` : `置顶 ${c.name}`}
                          >
                            <StarIcon size={13} />
                          </button>
                          <button
                            onClick={() => {
                              setEditing(c)
                              setFormOpen(true)
                            }}
                            className="icon-btn h-6 w-6"
                            title="编辑"
                            aria-label={`编辑 ${c.name}`}
                          >
                            <PencilIcon size={13} />
                          </button>
                          <button
                            onClick={() => setConfirmDelete([c.id])}
                            className="icon-btn h-6 w-6 hover:text-danger"
                            title="删除"
                            aria-label={`删除 ${c.name}`}
                          >
                            <TrashIcon size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CommandFormModal
        open={formOpen}
        editing={editing ? { ...editing, serverIds: liveIds(editing) } : null}
        defaults={
          typeof hostFilter === 'number' ? { scope: 'hosts', serverIds: [hostFilter] } : undefined
        }
        onClose={() => {
          setFormOpen(false)
          setEditing(null)
        }}
        onSubmit={(data) => {
          if (editing) update(editing.id, data)
          else add(data)
          setFormOpen(false)
          setEditing(null)
        }}
      />

      <Modal
        open={scopeOpen}
        title="分配主机"
        description={`调整选中的 ${visibleSelected.length} 条命令的适用范围`}
        onClose={() => setScopeOpen(false)}
      >
        <div className="space-y-3">
          <ScopeField
            scope={bulkScope}
            serverIds={bulkServerIds}
            onChange={(s, ids) => {
              setBulkScope(s)
              setBulkServerIds(ids)
              setBulkError('')
            }}
          />
          <p className="text-[11px] text-faint">会覆盖这些命令原有的主机分配。</p>
          {bulkError && (
            <div className="rounded-lg border border-danger/25 bg-danger-dim px-3 py-2 text-xs text-danger">
              {bulkError}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button className="btn-ghost" onClick={() => setScopeOpen(false)}>
              取消
            </button>
            <button className="btn-primary" onClick={applyBulkScope}>
              应用
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={confirmDelete != null}
        title="删除常用命令"
        width="sm"
        onClose={() => setConfirmDelete(null)}
      >
        <div className="space-y-4">
          <p className="text-[13px] text-soft">
            确定删除{' '}
            {confirmDelete?.length === 1
              ? `「${commands.find((c) => c.id === confirmDelete[0])?.name ?? ''}」`
              : `选中的 ${confirmDelete?.length ?? 0} 条命令`}
            吗？此操作不可撤销。
          </p>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setConfirmDelete(null)}>
              取消
            </button>
            <button className="btn-danger" onClick={doDelete}>
              <TrashIcon size={13} /> 删除
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
