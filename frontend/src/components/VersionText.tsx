import { useEffect } from 'react'
import { useUpdate } from '../store/update'

/** 当前版本号（如 v0.4.6）。版本号统一来自后端 GET /api/version，前端不再写死。 */
export default function VersionText({ className }: { className?: string }) {
  const version = useUpdate((s) => s.version)
  const loadVersion = useUpdate((s) => s.loadVersion)

  useEffect(() => {
    void loadVersion()
  }, [loadVersion])

  if (!version) return null
  return <span className={className}>v{version}</span>
}
