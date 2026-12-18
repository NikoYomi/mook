import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { TermBgId } from '../terminal/backgrounds'

export type ThemeMode = 'dark' | 'light' | 'claude' | 'system'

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
    { name: 'mook.settings', version: 1 },
  ),
)

export function resolveTheme(theme: ThemeMode): 'dark' | 'light' | 'claude' {
  if (theme === 'system') {
    return typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: light)').matches
      ? 'light'
      : 'dark'
  }
  return theme
}

const THEME_COLORS: Record<'dark' | 'light' | 'claude', string> = {
  dark: '#05080f',
  light: '#f4f5f8',
  claude: '#faf9f5',
}

export function applyTheme(theme: ThemeMode) {
  const resolved = resolveTheme(theme)
  document.documentElement.dataset.theme = resolved
  document.documentElement.style.colorScheme = resolved === 'dark' ? 'dark' : 'light'
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLORS[resolved])
}
