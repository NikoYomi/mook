import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { api, type CommandPayload, type CommonCommandItem } from '../api/client'

export type CommandScope = 'all' | 'hosts'

export interface CommandItem {
  id: string
  name: string
  command: string
  category?: string
  createdAt: number
  usageCount?: number
  pinned?: boolean
  scope: CommandScope
  serverIds: number[]
}

interface CommandsState {
  commands: CommandItem[]
  synced: boolean
  init: () => Promise<void>
  reload: () => Promise<void>
  add: (c: CommandPayload) => Promise<CommandItem>
  update: (id: string, c: CommandPayload) => Promise<void>
  remove: (id: string) => Promise<void>
  replace: (commands: CommandItem[]) => void
  use: (id: string) => Promise<void>
  togglePin: (id: string) => Promise<void>
}

// 排序：置顶优先 → 使用次数降序 → 保持原相对顺序
export function sortCommands(list: CommandItem[]): CommandItem[] {
  return [...list].sort((a, b) => {
    const pa = a.pinned ? 1 : 0
    const pb = b.pinned ? 1 : 0
    if (pa !== pb) return pb - pa
    const ua = a.usageCount ?? 0
    const ub = b.usageCount ?? 0
    if (ua !== ub) return ub - ua
    return 0
  })
}

// 服务端条目 → 本地条目
function fromServer(c: CommonCommandItem): CommandItem {
  const scope: CommandScope = c.scope === 'hosts' ? 'hosts' : 'all'
  return {
    id: c.id,
    name: c.name,
    command: c.command,
    category: c.category,
    createdAt: 0,
    usageCount: c.usage_count ?? 0,
    pinned: !!c.pinned,
    scope,
    serverIds: scope === 'hosts' ? (c.server_ids ?? []) : [],
  }
}

function toServer(c: CommandItem): CommonCommandItem {
  return {
    id: c.id,
    name: c.name,
    command: c.command,
    category: c.category,
    usage_count: c.usageCount ?? 0,
    pinned: !!c.pinned,
    scope: c.scope,
    server_ids: c.scope === 'hosts' ? c.serverIds : [],
  }
}

// 全量替换（旧版备份还原 / 首次写入默认命令）时推送到服务端
function sync(commands: CommandItem[]) {
  api.saveCommands(commands.map(toServer)).catch((err) => {
    console.warn('同步常用命令到服务端失败：', err)
  })
}

const DEFAULTS: CommandItem[] = [
  { id: 'seed-1', name: '容器列表', command: 'docker ps -a', category: 'Docker', createdAt: 0, scope: 'all', serverIds: [] },
  { id: 'seed-2', name: '容器资源监控', command: 'docker stats', category: 'Docker', createdAt: 0, scope: 'all', serverIds: [] },
  { id: 'seed-3', name: '镜像列表', command: 'docker images', category: 'Docker', createdAt: 0, scope: 'all', serverIds: [] },
  { id: 'seed-4', name: '容器日志（最近运行）', command: 'docker logs -f --tail 100 $(docker ps -q | head -1)', category: 'Docker', createdAt: 0, scope: 'all', serverIds: [] },
  { id: 'seed-5', name: 'Docker 磁盘占用', command: 'docker system df', category: 'Docker', createdAt: 0, scope: 'all', serverIds: [] },
  { id: 'seed-6', name: 'Compose 服务状态', command: 'docker compose ps', category: 'Compose', createdAt: 0, scope: 'all', serverIds: [] },
  { id: 'seed-7', name: 'Compose 日志（跟随）', command: 'docker compose logs --tail 100 -f', category: 'Compose', createdAt: 0, scope: 'all', serverIds: [] },
  { id: 'seed-8', name: 'Compose 启动', command: 'docker compose up -d', category: 'Compose', createdAt: 0, scope: 'all', serverIds: [] },
  { id: 'seed-9', name: 'Compose 停止', command: 'docker compose down', category: 'Compose', createdAt: 0, scope: 'all', serverIds: [] },
  { id: 'seed-10', name: 'Compose 重启', command: 'docker compose restart', category: 'Compose', createdAt: 0, scope: 'all', serverIds: [] },
]

// 旧版默认命令（v1），用于版本迁移时识别「仍是默认值、未自定义」的用户
const OLD_SEED_IDS = ['seed-1', 'seed-2', 'seed-3', 'seed-4', 'seed-5', 'seed-6']

export const useCommands = create<CommandsState>()(
  persist(
    (set, get) => ({
      commands: DEFAULTS,
      synced: false,
      async init() {
        try {
          const list = await api.listCommands()
          if (list && list.length > 0) {
            set({ commands: sortCommands(list.map(fromServer)), synced: true })
            return
          }
          // 服务端尚无记录：把当前（默认或本地自定义）命令首次写入 /data
          const current = sortCommands(get().commands)
          await api.saveCommands(current.map(toServer))
          set({ commands: current, synced: true })
        } catch {
          set({ synced: false })
        }
      },
      async reload() {
        try {
          const list = await api.listCommands()
          set({ commands: sortCommands(list.map(fromServer)), synced: true })
        } catch {
          set({ synced: false })
        }
      },
      async add(c) {
        const res = await api.createCommand({
          name: c.name,
          command: c.command,
          category: c.category,
          pinned: c.pinned ?? false,
          scope: c.scope ?? 'all',
          server_ids: c.server_ids ?? [],
        })
        const item = fromServer(res.command)
        set({ commands: sortCommands([item, ...get().commands]), synced: true })
        return item
      },
      async update(id, c) {
        const res = await api.updateCommand(id, c)
        const item = fromServer(res.command)
        set({
          commands: sortCommands(get().commands.map((x) => (x.id === id ? item : x))),
          synced: true,
        })
      },
      async remove(id) {
        await api.deleteCommand(id)
        set({ commands: sortCommands(get().commands.filter((x) => x.id !== id)), synced: true })
      },
      replace(commands) {
        const next = sortCommands(commands)
        set({ commands: next })
        if (get().synced) sync(next)
      },
      async use(id) {
        // 乐观更新本地次数并重新排序；服务端异步 +1
        const next = sortCommands(
          get().commands.map((x) => (x.id === id ? { ...x, usageCount: (x.usageCount ?? 0) + 1 } : x)),
        )
        set({ commands: next })
        try {
          await api.useCommand(id)
        } catch (err) {
          console.warn('记录命令使用次数失败：', err)
        }
      },
      async togglePin(id) {
        const cur = get().commands.find((x) => x.id === id)
        if (!cur) return
        const res = await api.updateCommand(id, { pinned: !cur.pinned })
        const item = fromServer(res.command)
        set({
          commands: sortCommands(get().commands.map((x) => (x.id === id ? item : x))),
          synced: true,
        })
      },
    }),
    {
      name: 'mook.commands',
      version: 4,
      migrate(persisted, version) {
        const raw = persisted as { commands?: CommandItem[] } | undefined
        let list = raw?.commands
        // v1：旧版 6 条默认命令 → 新默认
        if (version < 2 && Array.isArray(list)) {
          const ids = list.map((c) => c.id)
          const isOldDefaults =
            ids.length === OLD_SEED_IDS.length &&
            OLD_SEED_IDS.every((id) => ids.includes(id))
          if (isOldDefaults) {
            return { ...raw, commands: DEFAULTS }
          }
        }
        // v4：补齐适用范围字段（旧命令一律视为通用）
        if (version < 4 && Array.isArray(list)) {
          list = list.map((c) => ({
            ...c,
            scope: c.scope === 'hosts' ? 'hosts' : 'all',
            serverIds: Array.isArray(c.serverIds) ? c.serverIds : [],
          }))
          return { ...raw, commands: list }
        }
        return raw
      },
    },
  ),
)
