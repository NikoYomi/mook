import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { TermBgId } from '../terminal/backgrounds'

export type ThemeMode = 'dark' | 'light' | 'claude' | 'chatgpt' | 'deepseek' | 'system'
export type ResolvedTheme = 'dark' | 'light' | 'claude' | 'chatgpt' | 'deepseek'

interface SettingsState {
  theme: ThemeMode
  english: boolean
  termBg: TermBgId
  termBgImage: string
  setTheme: (theme: ThemeMode) => void
  setEnglish: (english: boolean) => void
  setTermBg: (bg: TermBgId) => void
  setTermBgImage: (image: string) => void
  resetTermBg: () => void
}

// 已下线的终端背景 id：旧版本 localStorage 中保存过这些值的迁移回经典深色
const REMOVED_BG_IDS = new Set(['grid', 'gradient', 'matrix', 'waves'])

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'dark',
      english: false,
      termBg: 'classic',
      termBgImage: '',
      setTheme: (theme) => set({ theme }),
      setEnglish: (english) => set({ english }),
      setTermBg: (bg) => set({ termBg: bg }),
      setTermBgImage: (image) =>
        set({ termBgImage: image, termBg: image ? 'image' : 'classic' }),
      resetTermBg: () => set({ termBg: 'classic', termBgImage: '' }),
    }),
    {
      name: 'mook.settings',
      version: 2,
      migrate: (persisted, version) => {
        const state = { ...((persisted ?? {}) as Partial<SettingsState>) }
        if (version < 2 && typeof state.termBg === 'string' && REMOVED_BG_IDS.has(state.termBg)) {
          state.termBg = 'classic'
        }
        return state as SettingsState
      },
    },
  ),
)

export function resolveTheme(theme: ThemeMode): ResolvedTheme {
  if (theme === 'system') {
    return typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: light)').matches
      ? 'light'
      : 'dark'
  }
  return theme
}

const THEME_COLORS: Record<ResolvedTheme, string> = {
  dark: '#05080f',
  light: '#f4f5f8',
  claude: '#faf9f5',
  chatgpt: '#ffffff',
  deepseek: '#f7f9ff',
}

export function applyTheme(theme: ThemeMode) {
  const resolved = resolveTheme(theme)
  document.documentElement.dataset.theme = resolved
  document.documentElement.style.colorScheme = resolved === 'dark' ? 'dark' : 'light'
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLORS[resolved])
}
