import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { api, CommonCommandItem } from '../api/client'

/** 适用范围：global = 通用（所有主机可见）；hosts = 只在指定主机上可见 */
export type CommandScope = 'global' | 'hosts'

export interface CommandItem {
  id: string
  name: string
  command: string
  category?: string
  createdAt: number
  usageCount?: number
  pinned?: boolean
  scope: CommandScope
  /** scope 为 hosts 时关联的主机 id；global 时恒为空 */
  serverIds: number[]
}

/** 新增 / 编辑表单提交的内容 */
export interface CommandDraft {
  name: string
  command: string
  category?: string
  scope: CommandScope
  serverIds: number[]
}

interface CommandsState {
  commands: CommandItem[]
  synced: boolean
  init: () => Promise<void>
  /** 从服务端重新拉取（还原备份、单条写入失败后用） */
  reload: () => Promise<void>
  add: (c: CommandDraft) => void
  update: (id: string, c: CommandDraft) => void
  remove: (id: string) => void
  removeMany: (ids: string[]) => void
  /** 批量修改适用范围 */
  setScopeMany: (ids: string[], scope: CommandScope, serverIds: number[]) => void
  /** 全量替换（仅旧版明文备份还原使用） */
  replace: (commands: CommandItem[]) => void
  use: (id: string) => Promise<void>
  togglePin: (id: string) => void
}

function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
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

/** 命令在某台主机上是否可用：通用命令恒可用；指定主机的命令需关联了该主机 */
export function isAvailableOn(c: CommandItem, serverId: number | null): boolean {
  if (c.scope !== 'hosts') return true
  return serverId != null && c.serverIds.includes(serverId)
}

function normalize(c: Partial<CommandItem> & Pick<CommandItem, 'id' | 'name' | 'command'>): CommandItem {
  const scope: CommandScope = c.scope === 'hosts' ? 'hosts' : 'global'
  return {
    ...c,
    createdAt: c.createdAt ?? 0,
    scope,
    serverIds: scope === 'hosts' && Array.isArray(c.serverIds) ? c.serverIds : [],
  }
}

// 服务端条目 → 本地条目
function fromServer(c: CommonCommandItem): CommandItem {
  return normalize({
    id: c.id,
    name: c.name,
    command: c.command,
    category: c.category,
    createdAt: 0,
    usageCount: c.usage_count ?? 0,
    pinned: !!c.pinned,
    scope: c.scope,
    serverIds: c.server_ids ?? [],
  })
}

// 本地条目 → 服务端条目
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

const seed = (id: string, name: string, command: string, category: string): CommandItem => ({
  id,
  name,
  command,
  category,
  createdAt: 0,
  scope: 'global',
  serverIds: [],
})

const DEFAULTS: CommandItem[] = [
  seed('seed-1', '容器列表', 'docker ps -a', 'Docker'),
  seed('seed-2', '容器资源监控', 'docker stats', 'Docker'),
  seed('seed-3', '镜像列表', 'docker images', 'Docker'),
  seed('seed-4', '容器日志（最近运行）', 'docker logs -f --tail 100 $(docker ps -q | head -1)', 'Docker'),
  seed('seed-5', 'Docker 磁盘占用', 'docker system df', 'Docker'),
  seed('seed-6', 'Compose 服务状态', 'docker compose ps', 'Compose'),
  seed('seed-7', 'Compose 日志（跟随）', 'docker compose logs --tail 100 -f', 'Compose'),
  seed('seed-8', 'Compose 启动', 'docker compose up -d', 'Compose'),
  seed('seed-9', 'Compose 停止', 'docker compose down', 'Compose'),
  seed('seed-10', 'Compose 重启', 'docker compose restart', 'Compose'),
]

// 旧版默认命令（v1），用于版本迁移时识别「仍是默认值、未自定义」的用户
const OLD_SEED_IDS = ['seed-1', 'seed-2', 'seed-3', 'seed-4', 'seed-5', 'seed-6']

export const useCommands = create<CommandsState>()(
  persist(
    (set, get) => {
      // 单条写入失败（网络抖动、命令已被 agent 删除等）时，以服务端为准重新对齐，
      // 避免本地乐观更新与服务端长期不一致。
      const settle = (p: Promise<unknown>) => {
        p.catch((err) => {
          console.warn('同步常用命令到服务端失败：', err)
          void get().reload()
        })
      }
      // 日常增删改走单条接口：不会像全量覆盖那样冲掉 agent 同时写入的命令
      const pushOne = (c: CommandItem) => {
        if (get().synced) settle(api.updateCommand(c.id, toServer(c)))
      }

      return {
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
            const current = sortCommands(get().commands.map(normalize))
            await api.saveCommands(current.map(toServer))
            set({ commands: current, synced: true })
          } catch {
            set({ synced: false })
          }
        },
        async reload() {
          try {
            const list = await api.listCommands()
            set({ commands: sortCommands((list ?? []).map(fromServer)), synced: true })
          } catch {
            /* 拉取失败时保留本地状态 */
          }
        },
        add: (c) => {
          const item = normalize({ ...c, id: uid(), createdAt: Date.now() })
          set({ commands: sortCommands([item, ...get().commands]) })
          if (get().synced) settle(api.createCommand(toServer(item)))
        },
        update: (id, c) => {
          let changed: CommandItem | undefined
          const next = get().commands.map((x) => {
            if (x.id !== id) return x
            changed = normalize({ ...x, ...c })
            return changed
          })
          set({ commands: sortCommands(next) })
          if (changed) pushOne(changed)
        },
        remove: (id) => {
          set({ commands: get().commands.filter((x) => x.id !== id) })
          if (get().synced) settle(api.deleteCommand(id))
        },
        removeMany: (ids) => {
          const drop = new Set(ids)
          set({ commands: get().commands.filter((x) => !drop.has(x.id)) })
          if (get().synced) settle(Promise.all(ids.map((id) => api.deleteCommand(id))))
        },
        setScopeMany: (ids, scope, serverIds) => {
          const pick = new Set(ids)
          const changed: CommandItem[] = []
          const next = get().commands.map((x) => {
            if (!pick.has(x.id)) return x
            const item = normalize({ ...x, scope, serverIds })
            changed.push(item)
            return item
          })
          set({ commands: sortCommands(next) })
          if (get().synced) {
            settle(Promise.all(changed.map((c) => api.updateCommand(c.id, toServer(c)))))
          }
        },
        replace: (commands) => {
          const next = sortCommands(commands.map(normalize))
          set({ commands: next })
          if (get().synced) settle(api.saveCommands(next.map(toServer)))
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
        togglePin(id) {
          let changed: CommandItem | undefined
          const next = get().commands.map((x) => {
            if (x.id !== id) return x
            changed = { ...x, pinned: !x.pinned }
            return changed
          })
          set({ commands: sortCommands(next) })
          if (changed) pushOne(changed)
        },
      }
    },
    {
      name: 'mook.commands',
      version: 4,
      migrate(persisted, version) {
        const raw = persisted as { commands?: CommandItem[] } | undefined
        let list = raw?.commands
        // v1：旧版 6 条默认命令 → 新默认；v2 及以后保留（新字段使用默认值）
        if (version < 2 && Array.isArray(list)) {
          const ids = list.map((c) => c.id)
          const isOldDefaults =
            ids.length === OLD_SEED_IDS.length &&
            OLD_SEED_IDS.every((id) => ids.includes(id))
          if (isOldDefaults) {
            return { ...raw, commands: DEFAULTS }
          }
        }
        // v4：新增适用范围（scope / serverIds），老数据一律视为通用
        if (Array.isArray(list)) {
          list = list.map(normalize)
          return { ...raw, commands: list }
        }
        return raw
      },
    },
  ),
)
