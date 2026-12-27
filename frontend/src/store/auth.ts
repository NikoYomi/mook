import { create } from 'zustand'
import { api } from '../api/client'

interface AuthState {
  user: string | null
  /** 环境变量 MOOK_USERNAME 配置的用户名（供登录页预填/展示） */
  serverUsername: string
  loading: boolean
  init: () => Promise<void>
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  serverUsername: 'admin',
  loading: true,
  async init() {
    try {
      const s = await api.setupStatus()
      set({ serverUsername: s.username || 'admin' })
      const me = await api.me()
      set({ user: me.username })
    } catch {
      set({ user: null })
    } finally {
      set({ loading: false })
    }
  },
  async login(username, password) {
    const r = await api.login(username, password)
    set({ user: r.username })
  },
  async logout() {
    await api.logout()
    set({ user: null })
  },
}))
// 任一 API 返回 401（会话过期/被踢）时清空登录态，RequireAuth 自动跳转登录页。
if (typeof window !== 'undefined') {
  window.addEventListener('mook:unauthorized', () => {
    if (useAuth.getState().user !== null) {
      useAuth.setState({ user: null })
    }
  })
}
