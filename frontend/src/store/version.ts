import { create } from 'zustand'
import { api, type VersionInfo } from '../api/client'

interface VersionState {
  info: VersionInfo | null
  loading: boolean
  autoCheck: boolean
  check: (force?: boolean) => Promise<void>
  setAutoCheck: (v: boolean) => void
}

const AUTO_KEY = 'mook.update.autoCheck'

function readAutoCheck(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== '0'
  } catch {
    return true
  }
}

function parseVer(v: string): number[] {
  return String(v)
    .replace(/^v/i, '')
    .split(/[-+ ]/)[0]
    .split('.')
    .map((n) => {
      const x = parseInt(n, 10)
      return Number.isFinite(x) ? x : 0
    })
}

function isNewer(a: string, b: string): boolean {
  const pa = parseVer(a)
  const pb = parseVer(b)
  const n = Math.max(pa.length, pb.length)
  for (let i = 0; i < n; i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (x !== y) return x > y
  }
  return false
}

// 后端无法访问 GitHub 时，尝试由浏览器直连 GitHub API（支持 CORS）
async function browserCheck(current: string): Promise<VersionInfo | null> {
  try {
    const res = await fetch('https://api.github.com/repos/NikoYomi/mook/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (!res.ok) return null
    const rel = (await res.json()) as {
      tag_name?: string
      html_url?: string
      published_at?: string
      body?: string
    }
    const latest = String(rel.tag_name ?? '').replace(/^v/i, '')
    if (!latest) return null
    return {
      current,
      latest,
      has_update: isNewer(latest, current),
      release_url: rel.html_url || '',
      published_at: rel.published_at || '',
      release_notes: (rel.body || '').trim(),
      checked_at: Math.floor(Date.now() / 1000),
    }
  } catch {
    return null
  }
}

// 全局版本检查状态：登录后由 Workspace 触发，设置弹窗（关于页 / 侧栏红点）共用
export const useVersion = create<VersionState>((set, get) => ({
  info: null,
  loading: false,
  autoCheck: readAutoCheck(),
  check: async (force = false) => {
    if (get().loading) return
    set({ loading: true })
    try {
      let info = await api.checkVersion(force)
      if (info.error) {
        const fallback = await browserCheck(info.current)
        if (fallback) info = fallback
      }
      set({ info })
    } catch {
      /* 网络异常时保持上次结果 */
    } finally {
      set({ loading: false })
    }
  },
  setAutoCheck: (v) => {
    set({ autoCheck: v })
    try {
      localStorage.setItem(AUTO_KEY, v ? '1' : '0')
    } catch {
      /* ignore */
    }
  },
}))
