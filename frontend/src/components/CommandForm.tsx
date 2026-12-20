import { useEffect, useMemo, useState } from 'react'
import Modal from './Modal'
import { useServers } from '../store/servers'
import { useCommands } from '../store/commands'
import { api } from '../api/client'
import { extractCommand } from '../utils/command'
import type { CommandItem, CommandScope } from '../store/commands'
import { CheckCircleIcon, LoaderIcon, ServerIcon, SparklesIcon } from './icons'

export interface CommandFormData {
  name: string
  command: string
  category?: string
  pinned: boolean
  scope: CommandScope
  server_ids: number[]
}

export default function CommandForm({
  open,
  editing,
  onClose,
  onSubmit,
}: {
  open: boolean
  editing: CommandItem | null
  onClose: () => void
  onSubmit: (data: CommandFormData) => Promise<void> | void
}) {
  const servers = useServers((s) => s.servers)
  const loadServers = useServers((s) => s.load)
  const commands = useCommands((s) => s.commands)
  const categories = useMemo(
    () =>
      Array.from(
        new Set(
          commands
            .map((c) => (c.category ?? '').trim())
            .filter((c) => c !== ''),
        ),
      ).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [commands],
  )
  const [name, setName] = useState('')
  const [command, setCommand] = useState('')
  const [category, setCategory] = useState('')
  const [pinned, setPinned] = useState(false)
  const [scope, setScope] = useState<CommandScope>('all')
  const [serverIds, setServerIds] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // AI 生成命令
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')

  useEffect(() => {
    if (!open) return
    void loadServers()
    setName(editing?.name ?? '')
    setCommand(editing?.command ?? '')
    setCategory(editing?.category ?? '')
    setPinned(!!editing?.pinned)
    setScope(editing?.scope === 'hosts' ? 'hosts' : 'all')
    setServerIds(editing?.serverIds ?? [])
    setError('')
    setAiError('')
    setBusy(false)
    setAiBusy(false)
  }, [open, editing, loadServers])

  function toggleServer(id: number) {
    setServerIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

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

  async function submit() {
    if (!name.trim()) {
      setError('请填写命令名称')
      return
    }
    if (!command.trim()) {
      setError('请填写命令内容')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSubmit({
        name: name.trim(),
        command: command.trim(),
        category: category.trim() || undefined,
        pinned,
        scope,
        server_ids: scope === 'hosts' ? serverIds : [],
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
      setBusy(false)
    }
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
            className="input resize-none font-mono text-base sm:text-[13px]"
            placeholder="例如：df -h"
          />
        </label>

        <div>
          <label className="block">
            <span className="label">分类（可选）</span>
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="input"
              placeholder="例如：系统 / 网络 / 日志"
            />
          </label>
          {categories.length > 0 && (
            <div className="mt-2">
              <div className="mb-1 text-[11px] text-faint">已有分类（点击选择，也可以直接在上方输入新分类）</div>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => {
                  const active = category.trim() === cat
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(active ? '' : cat)}
                      aria-pressed={active}
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] transition-colors duration-150 ${
                        active
                          ? 'border-accent/50 bg-accent-dim text-accent-bright'
                          : 'border-line bg-panel-2/60 text-soft hover:border-line-strong hover:text-ink'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <div>
          <span className="label">适用范围</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setScope('all')}
              aria-pressed={scope === 'all'}
              className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-left text-[12px] transition-colors duration-150 ${
                scope === 'all'
                  ? 'border-accent/50 bg-accent-dim text-accent-bright'
                  : 'border-line bg-canvas/40 text-soft hover:border-line-strong hover:text-ink'
              }`}
            >
              <span className="flex items-center justify-between gap-2 font-medium">
                通用
                {scope === 'all' && <CheckCircleIcon size={13} />}
              </span>
              <span className="mt-0.5 block text-[11px] text-faint">所有主机可见</span>
            </button>
            <button
              type="button"
              onClick={() => setScope('hosts')}
              aria-pressed={scope === 'hosts'}
              className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-left text-[12px] transition-colors duration-150 ${
                scope === 'hosts'
                  ? 'border-accent/50 bg-accent-dim text-accent-bright'
                  : 'border-line bg-canvas/40 text-soft hover:border-line-strong hover:text-ink'
              }`}
            >
              <span className="flex items-center justify-between gap-2 font-medium">
                指定主机
                {scope === 'hosts' && <CheckCircleIcon size={13} />}
              </span>
              <span className="mt-0.5 block text-[11px] text-faint">仅勾选的主机可见</span>
            </button>
          </div>

          {scope === 'hosts' && (
            <div className="mt-2 rounded-lg border border-line bg-canvas/40 p-2">
              {servers.length === 0 ? (
                <p className="px-1 py-1.5 text-[11px] text-faint">
                  还没有服务器，保存后该命令会显示为「未关联主机」，可在「命令」页重新分配
                </p>
              ) : (
                <div className="grid max-h-40 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                  {servers.map((s) => {
                    const checked = serverIds.includes(s.id)
                    return (
                      <label
                        key={s.id}
                        className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[12px] transition-colors duration-150 ${
                          checked ? 'bg-accent-dim text-accent-bright' : 'text-soft hover:bg-panel-2 hover:text-ink'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleServer(s.id)}
                          className="shrink-0"
                        />
                        <ServerIcon size={12} className="shrink-0 opacity-70" />
                        <span className="truncate">{s.name}</span>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-soft">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(e) => setPinned(e.target.checked)}
            className="shrink-0"
          />
          置顶到最前
        </label>

        {error && (
          <div className="rounded-lg border border-danger/25 bg-danger-dim px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose} disabled={busy} title="取消，不保存">
            取消
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy} title="保存常用命令">
            {busy ? '保存中…' : editing ? '保存修改' : '添加'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
