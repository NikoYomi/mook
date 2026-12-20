import { ReactElement, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './store/auth'
import { useSettings, applyTheme } from './store/settings'
import Login from './pages/Login'
import Pair from './pages/Pair'
import Workspace from './components/Workspace'
import BackgroundFX from './components/BackgroundFX'
import { LoaderIcon, TerminalIcon } from './components/icons'

function FullScreenLoader() {
  return (
    <div className="relative z-10 flex h-full items-center justify-center bg-app">
      <div className="flex flex-col items-center gap-4">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/20 bg-accent-dim text-accent">
          <TerminalIcon size={24} />
        </span>
        <div className="flex items-center gap-2 text-sm text-soft">
          <LoaderIcon size={15} className="animate-spin" />
          正在加载…
        </div>
      </div>
    </div>
  )
}

function RequireAuth({ children }: { children: ReactElement }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) {
    return <FullScreenLoader />
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }
  return children
}

export default function App() {
  const init = useAuth((s) => s.init)
  useEffect(() => {
    init()
  }, [init])

  const theme = useSettings((s) => s.theme)
  const colorMode = useSettings((s) => s.colorMode)
  useEffect(() => {
    applyTheme(theme, colorMode)
    if (colorMode !== 'auto') return
    // 自动模式：按本地时区在白天 / 夜间之间切换，每分钟检查一次
    const timer = window.setInterval(() => applyTheme(theme, colorMode), 60_000)
    return () => window.clearInterval(timer)
  }, [theme, colorMode])

  // 移动端软键盘弹出/收起时同步可视视口高度，避免终端输入区被键盘遮挡
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const apply = () => {
      document.documentElement.style.setProperty('--app-height', `${Math.round(vv.height)}px`)
    }
    apply()
    vv.addEventListener('resize', apply)
    vv.addEventListener('scroll', apply)
    return () => {
      vv.removeEventListener('resize', apply)
      vv.removeEventListener('scroll', apply)
      document.documentElement.style.removeProperty('--app-height')
    }
  }, [])

  return (
    <>
      <BackgroundFX />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/pair" element={<RequireAuth><Pair /></RequireAuth>} />
        <Route path="/*" element={<RequireAuth><Workspace /></RequireAuth>} />
      </Routes>
    </>
  )
}