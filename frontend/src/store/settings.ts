import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { TermBgId } from '../terminal/backgrounds'

export type ThemeId = 'native' | 'claude' | 'gpt' | 'deepseek'
/** 兼容旧命名：主题选择统一使用 ThemeId */
export type ThemeMode = ThemeId
export type ColorMode = 'light' | 'dark' | 'auto'
export type ResolvedScheme = 'light' | 'dark'
export type ResolvedTheme = `${ThemeId}-${ResolvedScheme}`

export const COLOR_MODE_ORDER: ColorMode[] = ['light', 'dark', 'auto']
export const THEME_IDS: ThemeId[] = ['native', 'claude', 'gpt', 'deepseek']

interface SettingsState {
  theme: ThemeId
  colorMode: ColorMode
  english: boolean
  termBg: TermBgId
  termBgImage: string
  setTheme: (theme: ThemeId) => void
  setColorMode: (mode: ColorMode) => void
  cycleColorMode: () => void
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
      theme: 'native',
      colorMode: 'auto',
      english: false,
      termBg: 'classic',
      termBgImage: '',
      setTheme: (theme) => set({ theme }),
      setColorMode: (colorMode) => set({ colorMode }),
      cycleColorMode: () =>
        set((state) => ({
          colorMode:
            COLOR_MODE_ORDER[(COLOR_MODE_ORDER.indexOf(state.colorMode) + 1) % COLOR_MODE_ORDER.length],
        })),
      setEnglish: (english) => set({ english }),
      setTermBg: (bg) => set({ termBg: bg }),
      setTermBgImage: (image) =>
        set({ termBgImage: image, termBg: image ? 'image' : 'classic' }),
      resetTermBg: () => set({ termBg: 'classic', termBgImage: '' }),
    }),
    {
      name: 'mook.settings',
      version: 3,
      migrate: (persisted, version) => {
        const state = { ...((persisted ?? {}) as Record<string, unknown>) }
        if (version < 2 && typeof state.termBg === 'string' && REMOVED_BG_IDS.has(state.termBg)) {
          state.termBg = 'classic'
        }
        if (version < 3) {
          // 旧版：dark / light / system / claude / chatgpt / deepseek
          // 新版：theme (native|claude|gpt|deepseek) + colorMode (light|dark|auto)
          const old = typeof state.theme === 'string' ? state.theme : 'dark'
          const map: Record<string, [ThemeId, ColorMode]> = {
            dark: ['native', 'dark'],
            light: ['native', 'light'],
            system: ['native', 'auto'],
            claude: ['claude', 'light'],
            chatgpt: ['gpt', 'light'],
            deepseek: ['deepseek', 'light'],
            native: ['native', 'auto'],
            gpt: ['gpt', 'light'],
          }
          const [theme, colorMode] = map[old] ?? ['native', 'auto']
          state.theme = theme
          state.colorMode = colorMode
        }
        if (typeof state.theme !== 'string' || !THEME_IDS.includes(state.theme as ThemeId)) {
          state.theme = 'native'
        }
        if (typeof state.colorMode !== 'string' || !COLOR_MODE_ORDER.includes(state.colorMode as ColorMode)) {
          state.colorMode = 'auto'
        }
        return state as unknown as SettingsState
      },
    },
  ),
)

/** 解析白天 / 夜间：手动模式直接返回，自动模式按用户本地时区（06:00–17:59 白天）。 */
export function resolveScheme(colorMode: ColorMode): ResolvedScheme {
  if (colorMode === 'light' || colorMode === 'dark') return colorMode
  const hour = new Date().getHours()
  return hour >= 6 && hour < 18 ? 'light' : 'dark'
}

export function resolveTheme(theme: ThemeId, colorMode: ColorMode): ResolvedTheme {
  const safeTheme: ThemeId = THEME_IDS.includes(theme) ? theme : 'native'
  return `${safeTheme}-${resolveScheme(colorMode)}` as ResolvedTheme
}

const THEME_COLORS: Record<ResolvedTheme, string> = {
  'native-light': '#f4f5f8',
  'native-dark': '#060911',
  'claude-light': '#faf9f5',
  'claude-dark': '#1f1e1d',
  'gpt-light': '#ffffff',
  'gpt-dark': '#212121',
  'deepseek-light': '#f9f8f7',
  'deepseek-dark': '#0a0a0c',
}

export function applyTheme(theme: ThemeId, colorMode: ColorMode) {
  const scheme = resolveScheme(colorMode)
  const resolved = resolveTheme(theme, colorMode)
  const root = document.documentElement
  root.dataset.theme = THEME_IDS.includes(theme) ? theme : 'native'
  root.dataset.scheme = scheme
  root.style.colorScheme = scheme
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLORS[resolved])
}
