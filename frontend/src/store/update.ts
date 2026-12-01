import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { api, type UpdateInfo } from '../api/client'

interface UpdateState {
  /** 当前版本号（不带 v 前缀）；尚未从后端取得时为空 */
  version: string
  /** 最近一次版本检查结果 */
  info: UpdateInfo | null
  checking: boolean
  /** 用户选择「此版本不再提示」的版本号（持久化在浏览器） */
  dismissed: string
  loadVersion: () => Promise<void>
  /** force=true：用户手动检查，跳过后端缓存与自动检查开关 */
  check: (force?: boolean) => Promise<UpdateInfo | null>
  setEnabled: (enabled: boolean) => Promise<void>
  dismiss: (version: string) => void
}

let versionLoading: Promise<void> | null = null

export const useUpdate = create<UpdateState>()(
  persist(
    (set, get) => ({
      version: '',
      info: null,
      checking: false,
      dismissed: '',
      async loadVersion() {
        if (get().version) return
        if (!versionLoading) {
          versionLoading = (async () => {
            try {
              const r = await api.version()
              set({ version: r.version })
            } catch {
              /* 取不到版本号只影响页脚显示，不打扰用户 */
            } finally {
              versionLoading = null
            }
          })()
        }
        await versionLoading
      },
      async check(force = false) {
        set({ checking: true })
        try {
          const info = await api.checkUpdate(force)
          set({ info, version: info.current || get().version })
          return info
        } catch {
          return null
        } finally {
          set({ checking: false })
        }
      },
      async setEnabled(enabled) {
        await api.saveUpdateSettings(enabled)
        const info = get().info
        if (info) set({ info: { ...info, enabled } })
        // 重新打开后立即检查一次，让「关于」页马上有结果
        if (enabled) await get().check()
      },
      dismiss(version) {
        set({ dismissed: version })
      },
    }),
    {
      name: 'mook.update',
      version: 1,
      partialize: (s) => ({ dismissed: s.dismissed }),
    },
  ),
)

/** 是否有「未被用户忽略」的新版本 —— 用于小红点 */
export function hasPendingUpdate(s: Pick<UpdateState, 'info' | 'dismissed'>): boolean {
  return Boolean(s.info?.has_update && s.info.latest && s.info.latest !== s.dismissed)
}
