import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import CommandFormModal from './CommandForm'
import { isAvailableOn, useCommands, type CommandItem } from '../store/commands'
import {
  CommandIcon,
  ListIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  ServerIcon,
  StarIcon,
  TrashIcon,
} from './icons'

interface Props {
  onRun: (command: string) => void
  /** 当前激活终端对应的主机；没有打开终端时为 null（此时只显示通用命令） */
  serverId: number | null
}

type ScopeFilter = 'all' | 'host' | 'global'

export default function CommonCommands({ onRun, serverId }: Props) {
  const { commands, add, update, remove, use, togglePin } = useCommands()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [scopeFilterRaw, setScopeFilter] = useState<ScopeFilter>('all')
  // 没有激活的主机时不显示筛选条，筛选也随之失效
  const scopeFilter: ScopeFilter = serverId == null ? 'all' : scopeFilterRaw
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CommandItem | null>(null)

  // 当前主机可用的命令：通用 + 关联了本机的
  const available = useMemo(
    () => commands.filter((c) => isAvailableOn(c, serverId)),
    [commands, serverId],
  )
  const hostCount = useMemo(() => available.filter((c) => c.scope === 'hosts').length, [available])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return available.filter((c) => {
      if (scopeFilter === 'host' && c.scope !== 'hosts') return false
      if (scopeFilter === 'global' && c.scope !== 'global') return false
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        c.command.toLowerCase().includes(q) ||
        (c.category ?? '').toLowerCase().includes(q)
      )
    })
  }, [available, query, scopeFilter])

  const filters: { key: ScopeFilter; label: string; count: number }[] = [
    { key: 'all', label: '全部', count: available.length },
    { key: 'host', label: '本机', count: hostCount },
    { key: 'global', label: '通用', count: available.length - hostCount },
  ]

  function handleRun(c: CommandItem) {
    onRun(c.command)
    void use(c.id) // 记录使用次数（自动排序依据），失败不影响运行
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
        <div className="relative flex-1">
          <SearchIcon
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索命令…"
            className="input py-1.5 pl-8 text-[13px]"
            aria-label="搜索常用命令"
          />
        </div>
        <button
          onClick={() => {
            setEditing(null)
            setFormOpen(true)
          }}
          className="btn-primary px-2.5 py-1.5"
          title="添加常用命令"
          aria-label="添加常用命令"
        >
          <PlusIcon size={15} />
        </button>
        <button
          onClick={() => navigate('/commands')}
          className="btn-ghost px-2.5 py-1.5"
          title="管理全部常用命令（按主机分配、批量操作）"
          aria-label="管理全部常用命令"
        >
          <ListIcon size={15} />
        </button>
      </div>

      {serverId != null && (
        <div className="flex items-center gap-1 border-b border-line px-3 py-1.5" role="tablist" aria-label="按范围筛选">
          {filters.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={scopeFilter === f.key}
              onClick={() => setScopeFilter(f.key)}
              className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] transition-colors duration-150 ${
                scopeFilter === f.key
                  ? 'bg-accent-dim text-accent-bright'
                  : 'text-faint hover:bg-panel-2 hover:text-soft'
              }`}
            >
              {f.label} {f.count}
            </button>
          ))}
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-panel-2 text-faint">
              <CommandIcon size={22} />
            </span>
            <p className="text-[13px] text-soft">
              {available.length === 0
                ? '还没有常用命令'
                : scopeFilter === 'host' && hostCount === 0
                  ? '这台主机还没有专属命令'
                  : '没有匹配的命令'}
            </p>
            {(available.length === 0 || (scopeFilter === 'host' && hostCount === 0)) && (
              <button
                className="btn-soft mt-1"
                onClick={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
                title="添加常用命令"
              >
                <PlusIcon size={13} /> {available.length === 0 ? '添加第一条命令' : '添加本机命令'}
              </button>
            )}
          </div>
        ) : (
          filtered.map((c) => (
            <div
              key={c.id}
              className={`group rounded-xl border bg-panel-2 p-2.5 transition-colors duration-150 hover:border-line-strong ${
                c.pinned ? 'border-accent/30' : 'border-line'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {c.pinned ? (
                    <StarIcon size={14} className="shrink-0 fill-accent text-accent" />
                  ) : (
                    <CommandIcon size={14} className="shrink-0 text-accent" />
                  )}
                  <span className="truncate text-[13px] font-medium text-ink">{c.name}</span>
                </div>
                <div className="flex shrink-0 items-center gap-0.5 sm:opacity-0 sm:transition-opacity sm:duration-150 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                  <button
                    onClick={() => handleRun(c)}
                    className="icon-btn h-6 w-6 hover:text-accent"
                    title="在终端中运行"
                    aria-label={`运行 ${c.name}`}
                  >
                    <PlayIcon size={13} />
                  </button>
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
                    onClick={() => remove(c.id)}
                    className="icon-btn h-6 w-6 hover:text-danger"
                    title="删除"
                    aria-label={`删除 ${c.name}`}
                  >
                    <TrashIcon size={13} />
                  </button>
                </div>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-md border border-line/70 bg-canvas/70 px-2 py-1 font-mono text-[11px] text-accent-bright/90">
                  {c.command}
                </code>
                {c.scope === 'hosts' && (
                  <span
                    className="chip shrink-0 border-info/25 bg-info/10 py-0 text-info"
                    title={
                      c.serverIds.length > 1
                        ? `本机命令（共关联 ${c.serverIds.length} 台主机）`
                        : '本机命令（只在这台主机显示）'
                    }
                  >
                    <ServerIcon size={10} />
                    本机
                  </span>
                )}
                {c.category && (
                  <span className="chip shrink-0 py-0 text-faint">{c.category}</span>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <CommandFormModal
        open={formOpen}
        editing={editing}
        defaults={
          // 在「本机」筛选下添加，默认就归到当前主机
          scopeFilter === 'host' && serverId != null
            ? { scope: 'hosts', serverIds: [serverId] }
            : undefined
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
    </div>
  )
}
