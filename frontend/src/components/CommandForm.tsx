import { useEffect, useState } from 'react'
import Modal from './Modal'
import { useServers } from '../store/servers'
import type { CommandDraft, CommandItem, CommandScope } from '../store/commands'
import { api } from '../api/client'
import { extractCommand } from '../utils/command'
import { GlobeIcon, LoaderIcon, ServerIcon, SparklesIcon } from './icons'

/** 主机多选列表（适用范围选「指定主机」时使用） */
export function HostPicker({
  value,
  onChange,
}: {
  value: number[]
  onChange: (ids: number[]) => void
}) {
  const servers = useServers((s) => s.servers)
  const load = useServers((s) => s.load)

  useEffect(() => {
    if (servers.length === 0) void load()
    // 只在挂载时兜底拉一次；之后以 store 为准
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (servers.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line-strong px-3 py-4 text-center text-[12px] text-faint">
        还没有服务器，请先到「服务器」页面添加
      </div>
    )
  }

  const selected = new Set(value)
  const allChecked = servers.every((s) => selected.has(s.id))

  function toggle(id: number) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onChange(servers.filter((s) => next.has(s.id)).map((s) => s.id))
  }

  return (
    <div className="rounded-lg border border-line bg-canvas/40">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-[11px] text-faint">
        <span>
          已选 {servers.filter((s) => selected.has(s.id)).length} / {servers.length} 台
        </span>
        <button
          type="button"
          className="cursor-pointer text-accent hover:text-accent-bright"
          onClick={() => onChange(allChecked ? [] : servers.map((s) => s.id))}
          title={allChecked ? '取消全部勾选' : '勾选全部主机'}
        >
          {allChecked ? '全不选' : '全选'}
        </button>
      </div>
      <div className="max-h-40 overflow-y-auto p-1">
        {servers.map((s) => (
          <label
            key={s.id}
            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors duration-150 hover:bg-panel-2"
          >
            <input
              type="checkbox"
              checked={selected.has(s.id)}
              onChange={() => toggle(s.id)}
              className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--color-accent)]"
            />
            <span className="min-w-0 flex-1 truncate text-ink">{s.name}</span>
            <span className="shrink-0 truncate font-mono text-[11px] text-faint">{s.host}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

/** 适用范围选择：通用 / 指定主机（含主机多选） */
export function ScopeField({
  scope,
  serverIds,
  onChange,
}: {
  scope: CommandScope
  serverIds: number[]
  onChange: (scope: CommandScope, serverIds: number[]) => void
}) {
  const options: { key: CommandScope; label: string; hint: string; icon: typeof GlobeIcon }[] = [
    { key: 'global', label: '通用', hint: '所有主机都能用', icon: GlobeIcon },
    { key: 'hosts', label: '指定主机', hint: '只在勾选的主机上显示', icon: ServerIcon },
  ]
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="适用范围">
        {options.map((o) => {
          const active = scope === o.key
          const Icon = o.icon
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.key, serverIds)}
              title={o.hint}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors duration-150 ${
                active
                  ? 'border-accent/40 bg-accent-dim text-accent-bright'
                  : 'border-line text-soft hover:border-line-strong hover:text-ink'
              }`}
            >
              <Icon size={15} className={active ? 'shrink-0 text-accent' : 'shrink-0 text-faint'} />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">{o.label}</span>
                <span className="block truncate text-[11px] text-faint">{o.hint}</span>
              </span>
            </button>
          )
        })}
      </div>
      {scope === 'hosts' && (
        <HostPicker value={serverIds} onChange={(ids) => onChange('hosts', ids)} />
      )}
    </div>
  )
}

export default function CommandFormModal({
  open,
  editing,
  defaults,
  onClose,
  onSubmit,
}: {
  open: boolean
  editing: CommandItem | null
  /** 新增时的默认适用范围（例如在某台主机的终端里添加「本机命令」） */
  defaults?: { scope: CommandScope; serverIds: number[] }
  onClose: () => void
  onSubmit: (data: CommandDraft) => void
}) {
  const [name, setName] = useState('')
  const [command, setCommand] = useState('')
  const [category, setCategory] = useState('')
  const [scope, setScope] = useState<CommandScope>('global')
  const [serverIds, setServerIds] = useState<number[]>([])
  const [error, setError] = useState('')
  // AI 生成命令
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')

  useEffect(() => {
    if (open) {
      setName(editing?.name ?? '')
      setCommand(editing?.command ?? '')
      setCategory(editing?.category ?? '')
      setScope(editing?.scope ?? defaults?.scope ?? 'global')
      setServerIds(editing?.serverIds ?? defaults?.serverIds ?? [])
      setError('')
      setAiError('')
    }
    // defaults 只在弹窗打开的瞬间取一次，打开期间不随外部变化重置表单
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing])

  /** 用「名称」框里输入的自然语言，让 AI 生成命令并填入命令框。
   *  注意：只在鼠标点击 ✨ 按钮时触发；名称输入框内按回车不会触发 AI。 */
  async function generateByAI() {
    setAiError('')
    const prompt = name.trim()
    if (!prompt) {
      setAiError('请先填写命令名称，再点击右侧 AI 图标生成命令')
      return
    }
    setAiBusy(true)
    try {
      const res = await api.aiCommand(prompt)
      const cmd = extractCommand(res.result)
      if (cmd) {
        setCommand(cmd)
        setAiError('')
      } else {
        setAiError('AI 未能生成有效命令，请换个说法再试')
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI 调用失败')
    } finally {
      setAiBusy(false)
    }
  }

  function submit() {
    if (!name.trim()) {
      setError('请填写命令名称')
      return
    }
    if (!command.trim()) {
      setError('请填写命令内容')
      return
    }
    if (scope === 'hosts' && serverIds.length === 0) {
      setError('请至少勾选一台主机，或把适用范围改为「通用」')
      return
    }
    onSubmit({
      name: name.trim(),
      command: command.trim(),
      category: category.trim() || undefined,
      scope,
      serverIds: scope === 'hosts' ? serverIds : [],
    })
  }

  return (
    <Modal
      open={open}
      title={editing ? '编辑常用命令' : '添加常用命令'}
      description="保存后点击运行，即可在终端中快速执行"
      onClose={onClose}
    >
      <div className="space-y-3">
        <label className="block">
          <span className="label">名称 *</span>
          <div className="relative">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input pr-11"
              placeholder="例如：查看磁盘占用，或描述你想做什么"
              autoFocus
            />
            <button
              type="button"
              onClick={generateByAI}
              disabled={aiBusy || !name.trim()}
              className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-accent transition-colors duration-150 hover:bg-accent/15 disabled:cursor-not-allowed disabled:opacity-40"
              title={name.trim() ? '根据名称自动生成命令' : '先填写名称，再点这里生成命令'}
              aria-label="AI 根据名称生成命令"
            >
              {aiBusy ? (
                <LoaderIcon size={14} className="animate-spin" />
              ) : (
                <SparklesIcon size={14} />
              )}
            </button>
          </div>
          <span className="mt-1 block text-[11px] text-faint">
            输入名称后点击右侧 ✨ 图标，AI 会把命令自动填入下方命令框（回车不会触发 AI）
          </span>
        </label>

        {aiError && (
          <div className="break-all rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-[11px] text-warn">
            {aiError}
          </div>
        )}

        <label className="block">
          <span className="label">命令 *</span>
          <textarea
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            rows={3}
            className="input resize-none font-mono text-[13px]"
            placeholder="例如：df -h"
          />
        </label>
        <label className="block">
          <span className="label">分类（可选）</span>
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="input"
            placeholder="例如：系统 / 网络 / 日志"
          />
        </label>
        <div>
          <span className="label">适用范围</span>
          <ScopeField
            scope={scope}
            serverIds={serverIds}
            onChange={(s, ids) => {
              setScope(s)
              setServerIds(ids)
            }}
          />
        </div>
        {error && (
          <div className="rounded-lg border border-danger/25 bg-danger-dim px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose} title="取消，不保存">
            取消
          </button>
          <button className="btn-primary" onClick={submit} title="保存常用命令">
            {editing ? '保存修改' : '添加'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
