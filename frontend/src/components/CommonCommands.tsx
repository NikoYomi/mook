import { useEffect, useMemo, useState } from 'react'
import CommandForm from './CommandForm'
import { Toast, useToast } from './Toast'
import { useCommands, type CommandItem } from '../store/commands'
import { useServers } from '../store/servers'
import {
  CommandIcon,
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
  /** 当前终端对应的服务器：用于只显示该主机可用的命令 */
  serverId?: number | null
}

export default function CommonCommands({ onRun, serverId }: Props) {
  const { commands, add, update, remove, use, togglePin } = useCommands()
  const servers = useServers((s) => s.servers)
  const [query, setQuery] = useState('')
  const [scopeFilter, setScopeFilter] = useState<'all' | 'host' | 'global'>('host')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CommandItem | null>(null)
  const { toast, showToast } = useToast(2000)

  useEffect(() => {
    setScopeFilter('host')
  }, [serverId])

  const serverName = (id: number) => servers.find((s) => s.id === id)?.name

  // 只保留当前主机可用的命令（通用 + 分配给该主机的）
  const scoped = useMemo(() => {
    if (serverId == null) return commands
    return commands.filter((c) => c.scope !== 'hosts' || c.serverIds.includes(serverId))
  }, [commands, serverId])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return scoped.filter((c) => {
      if (serverId != null) {
        if (scopeFilter === 'host' && !(c.scope === 'hosts' && c.serverIds.includes(serverId))) return false
        if (scopeFilter === 'global' && c.scope === 'hosts') return false
      }
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        c.command.toLowerCase().includes(q) ||
        (c.category ?? '').toLowerCase().includes(q)
      )
    })
  }, [scoped, query, scopeFilter, serverId])

  function handleRun(c: CommandItem) {
    onRun(c.command)
    void use(c.id) // 记录使用次数（自动排序依据），失败不影响运行
  }

  async function handleRemove(c: CommandItem) {
    if (!window.confirm(`确定删除命令「${c.name}」吗？`)) return
    try {
      await remove(c.id)
      showToast('已删除')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败', 'err')
    }
  }

  async function handleTogglePin(c: CommandItem) {
    try {
      await togglePin(c.id)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '操作失败', 'err')
    }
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
            className="input py-1.5 pl-8 text-base sm:text-[13px]"
            aria-label="搜索常用命令"
          />
        </div>
        <button
          onClick={() => {
            setEditing(null)
            setFormOpen(true)
          }}
          className="btn-primary px-2.5"
          title="添加常用命令"
          aria-label="添加常用命令"
        >
          <PlusIcon size={15} />
        </button>
      </div>

      {serverId != null && (
        <div className="flex shrink-0 items-center gap-1 border-b border-line px-3 py-1.5">
          {(
            [
              { key: 'host', label: '本机' },
              { key: 'global', label: '通用' },
              { key: 'all', label: '全部' },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setScopeFilter(f.key)}
              aria-pressed={scopeFilter === f.key}
              className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${
                scopeFilter === f.key
                  ? 'bg-accent-dim text-accent-bright'
                  : 'text-faint hover:bg-panel-2 hover:text-ink'
              }`}
            >
              {f.label}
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
              {commands.length === 0
                ? '还没有常用命令'
                : scopeFilter === 'host'
                  ? '这台主机还没有专属命令'
                  : '没有匹配的命令'}
            </p>
            {commands.length === 0 && (
              <button
                className="btn-soft mt-1"
                onClick={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
                title="添加常用命令"
              >
                <PlusIcon size={13} /> 添加第一条命令
              </button>
            )}
          </div>
        ) : (
          filtered.map((c) => {
            const hostOnly = c.scope === 'hosts'
            const isLocal = hostOnly && serverId != null && c.serverIds.includes(serverId)
            const hostLabel = hostOnly
              ? c.serverIds.length === 0
                ? '未关联主机'
                : isLocal
                  ? '本机'
                  : c.serverIds
                      .map((id) => serverName(id))
                      .filter(Boolean)
                      .slice(0, 2)
                      .join('、') || `${c.serverIds.length} 台主机`
              : ''
            return (
              <div
                key={c.id}
                className={`group rounded-xl border bg-panel-2/70 p-2.5 transition-colors duration-150 hover:border-line-strong hover:bg-panel-2 ${
                  c.pinned ? 'border-accent/35' : 'border-line'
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
                    {hostOnly && (
                      <span
                        className={`chip shrink-0 px-1.5 py-0 text-[10px] ${
                          isLocal ? 'border-accent/30 text-accent-bright' : 'text-faint'
                        }`}
                        title={
                          c.serverIds.length === 0
                            ? '未关联任何主机'
                            : c.serverIds.map((id) => serverName(id) ?? `#${id}`).join('、')
                        }
                      >
                        <ServerIcon size={9} className="shrink-0" />
                        {hostLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      onClick={() => handleRun(c)}
                      className="mr-0.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-accent-dim text-accent transition-colors duration-150 hover:bg-accent/20"
                      title="在终端中运行"
                      aria-label={`运行 ${c.name}`}
                    >
                      <PlayIcon size={12} />
                    </button>
                    <div className="flex items-center gap-0.5 sm:opacity-0 sm:transition-opacity sm:duration-150 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      <button
                        onClick={() => void handleTogglePin(c)}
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
                        onClick={() => void handleRemove(c)}
                        className="icon-btn h-6 w-6 hover:text-danger"
                        title="删除"
                        aria-label={`删除 ${c.name}`}
                      >
                        <TrashIcon size={13} />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-md border border-line/70 bg-canvas/70 px-2 py-1 font-mono text-[12px] text-accent-bright/90">
                    {c.command}
                  </code>
                  {c.category && (
                    <span className="chip shrink-0 py-0 text-faint">{c.category}</span>
                  )}
                </div>
              </div>
            )
          })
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
      <Toast toast={toast} />
    </div>
  )
}
