import { useEffect, useRef, useState } from 'react'
import { api, type ServerStats } from '../api/client'
import { useServers } from '../store/servers'
import { formatBytes, formatDateTime } from '../utils/command'
import { copyText } from '../utils/clipboard'
import {
  ActivityIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  CpuIcon,
  DatabaseIcon,
  HardDriveIcon,
  LoaderIcon,
  ServerIcon,
} from './icons'

const POLL_MS = 1000

export default function ServerInfo({
  serverId,
  onError,
}: {
  serverId: number | null
  onError?: (msg: string) => void
}) {
  const servers = useServers((s) => s.servers)
  const server = servers.find((s) => s.id === serverId)

  const host = server?.host ?? ''

  // 每台服务器最新数据的缓存：切换标签时立即显示该服务器上次数据，不闪空/不跳动
  const cacheRef = useRef<Map<number, ServerStats>>(new Map())
  const [, setTick] = useState(0)
  const [statsError, setStatsError] = useState('')
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef<number | undefined>(undefined)
  const lastErr = useRef('')
  // 用 ref 保存 onError：父组件重渲染产生新的内联函数时不会重启轮询
  const onErrorRef = useRef(onError)
  useEffect(() => {
    onErrorRef.current = onError
  }, [onError])

  // 串行轮询服务器实时状态（上一次完成后才排下一次），避免高延迟下请求重叠、响应乱序。
  // 失败时保留上一次数据（不闪烁清空），仅记录错误状态供 UI 提示。
  useEffect(() => {
    setStatsError('')
    if (serverId == null) return

    let stop = false
    let timer: number | undefined
    const load = async () => {
      // 页面不可见时暂停轮询；visibilitychange 恢复可见后立即继续
      if (document.hidden) return
      try {
        const s = await api.serverStats(serverId)
        if (stop) return
        cacheRef.current.set(serverId, s)
        setTick((v) => v + 1)
        setStatsError('')
      } catch (err) {
        if (!stop) {
          const msg = err instanceof Error ? err.message : '采集失败'
          setStatsError(msg)
          if (msg !== lastErr.current) {
            lastErr.current = msg
            onErrorRef.current?.(msg)
          }
        }
      } finally {
        if (!stop) timer = window.setTimeout(load, POLL_MS)
      }
    }
    const onVisibility = () => {
      if (!document.hidden && !stop) {
        window.clearTimeout(timer)
        void load()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    load()
    return () => {
      stop = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [serverId])

  if (!server) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2.5 p-4 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-panel-2 text-faint">
          <ServerIcon size={18} />
        </span>
        <p className="max-w-[13rem] text-xs leading-relaxed text-faint">
          打开一个终端后，这里会显示该服务器的详细信息
        </p>
      </div>
    )
  }

  async function copyHost() {
    if (!host) return
    const ok = await copyText(host)
    if (ok) {
      setCopied(true)
      window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 1500)
    }
  }

  const current = serverId != null ? cacheRef.current.get(serverId) ?? null : null
  const memPct = current && current.mem_total > 0 ? (current.mem_used / current.mem_total) * 100 : 0
  const diskPct = current && current.disk_total > 0 ? (current.disk_used / current.disk_total) * 100 : 0
  const cpu =
    current && Number.isFinite(current.cpu_percent) && current.cpu_percent >= 0
      ? `${Math.round(current.cpu_percent)}%`
      : '--'

  const tile = 'rounded-xl border border-line bg-panel-2 p-2.5'
  const tileLabel = 'flex items-center gap-1.5 text-[11px] text-faint'
  const tileValue = 'mt-1 font-mono text-lg font-semibold leading-tight text-ink'

  return (
    <div className="flex h-full flex-col space-y-3 overflow-y-auto p-3">
      <div className="flex items-center gap-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-dim text-accent ring-1 ring-accent/15">
          <ServerIcon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-ink">{server.name}</div>
          <button
            onClick={copyHost}
            className="group flex max-w-full cursor-pointer items-center gap-1 truncate font-mono text-[11px] text-faint transition-colors duration-150 hover:text-soft"
            title="点击复制 IP 地址"
            aria-label={`复制地址 ${server.host}`}
          >
            <span className="truncate">
              {server.username}@{server.host}
            </span>
            {copied ? (
              <CheckIcon size={12} className="shrink-0 text-accent" />
            ) : (
              <CopyIcon
                size={11}
                className="shrink-0 opacity-70 transition-opacity group-hover:opacity-100"
              />
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className={tile}>
          <div className={tileLabel}>
            <ActivityIcon size={12} />
            延迟
          </div>
          <div className={tileValue}>
            {current ? (
              <>
                {current.latency_ms}
                <span className="ml-1 text-xs font-normal text-faint">ms</span>
              </>
            ) : statsError ? (
              '--'
            ) : (
              <LoaderIcon size={14} className="animate-spin text-accent" />
            )}
          </div>
        </div>
        <div className={tile}>
          <div className={tileLabel}>
            <CpuIcon size={12} />
            CPU · {current?.cores || '-'} 核
          </div>
          <div className={tileValue}>{current ? cpu : statsError ? '--' : '…'}</div>
        </div>
      </div>

      {current && current.mem_total > 0 && (
        <div className={tile}>
          <div className="flex items-center justify-between gap-2">
            <span className={tileLabel}>
              <DatabaseIcon size={12} />
              内存
            </span>
            <span className="font-mono text-[11px] text-soft">
              {formatBytes(current.mem_used)} / {formatBytes(current.mem_total)}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
            <div
              className={`h-full rounded-full transition-all duration-300 ${memPct > 90 ? 'bg-danger' : memPct > 70 ? 'bg-warn' : 'bg-accent'}`}
              style={{ width: `${Math.min(100, memPct)}%` }}
            />
          </div>
        </div>
      )}

      {current && current.disk_total > 0 && (
        <div className={tile}>
          <div className="flex items-center justify-between gap-2">
            <span className={tileLabel}>
              <HardDriveIcon size={12} />
              硬盘
            </span>
            <span className="font-mono text-[11px] text-soft">
              {formatBytes(current.disk_used)} / {formatBytes(current.disk_total)}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
            <div
              className={`h-full rounded-full transition-all duration-300 ${diskPct > 90 ? 'bg-danger' : diskPct > 70 ? 'bg-warn' : 'bg-accent'}`}
              style={{ width: `${Math.min(100, diskPct)}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-faint">
        <span className="flex items-center gap-1.5">
          <ClockIcon size={12} />
          {current ? formatDateTime(new Date(current.ts * 1000).toISOString()) : '等待数据…'}
        </span>
        {current && statsError && <span className="text-danger">更新失败</span>}
      </div>
    </div>
  )
}
