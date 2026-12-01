import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import AiMarkdown from './AiMarkdown'
import { useUpdate } from '../store/update'
import { CheckCircleIcon, LoaderIcon, SparklesIcon } from './icons'

function formatTime(raw: string): string {
  if (!raw) return ''
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 设置 → 关于 里的「版本与更新」区块 */
export default function UpdatePanel({
  onToast,
}: {
  onToast: (msg: string, type?: 'ok' | 'err') => void
}) {
  const version = useUpdate((s) => s.version)
  const info = useUpdate((s) => s.info)
  const checking = useUpdate((s) => s.checking)
  const check = useUpdate((s) => s.check)
  const setEnabled = useUpdate((s) => s.setEnabled)
  const [toggling, setToggling] = useState(false)

  // 打开「关于」页时取一次结果（走后端缓存，不会频繁请求 GitHub）
  useEffect(() => {
    void check()
  }, [check])

  const enabled = info?.enabled ?? true
  const current = info?.current || version

  async function manualCheck() {
    const res = await check(true)
    if (!res) onToast('检查更新失败', 'err')
    else if (res.error) onToast(`检查更新失败：${res.error}`, 'err')
    else if (res.has_update) onToast(`发现新版本 v${res.latest}`)
    else onToast('当前已是最新版本')
  }

  async function toggle() {
    setToggling(true)
    try {
      await setEnabled(!enabled)
    } catch (err) {
      onToast(err instanceof Error ? err.message : '保存失败', 'err')
    } finally {
      setToggling(false)
    }
  }

  let status: ReactNode
  if (!info) {
    status = <span className="text-faint">正在读取…</span>
  } else if (info.has_update) {
    status = (
      <span className="flex items-center gap-1.5 text-accent-bright">
        <SparklesIcon size={13} className="text-accent" />
        发现新版本 v{info.latest}
      </span>
    )
  } else if (info.latest) {
    status = (
      <span className="flex items-center gap-1.5 text-soft">
        <CheckCircleIcon size={13} className="text-accent" />
        已是最新版本
      </span>
    )
  } else if (info.error) {
    status = <span className="text-warn">检查失败：{info.error}</span>
  } else {
    status = <span className="text-faint">{enabled ? '尚未检查' : '自动检查已关闭'}</span>
  }

  const checkedAt = formatTime(info?.checked_at ?? '')

  return (
    <div className="rounded-lg border border-line bg-panel-2 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink">
            当前版本 {current ? `v${current}` : '—'}
          </p>
          <div className="mt-1 text-[12px]">{status}</div>
          {info?.latest && info.error && (
            <p className="mt-0.5 text-[11px] text-warn">最近一次检查失败：{info.error}</p>
          )}
          {checkedAt && <p className="mt-0.5 text-[11px] text-faint">上次检查：{checkedAt}</p>}
        </div>
        <button
          onClick={manualCheck}
          disabled={checking}
          className="btn-soft flex-none"
          title="立即向 GitHub 查询最新版本"
        >
          {checking && <LoaderIcon size={13} className="animate-spin" />}
          检查更新
        </button>
      </div>

      {info?.has_update && (
        <div className="mt-3 space-y-2 border-t border-line pt-3">
          {info.notes.trim() && (
            <div className="max-h-48 overflow-y-auto rounded-md border border-line bg-canvas/40 p-2.5 text-[12px] text-soft">
              <AiMarkdown text={info.notes} />
            </div>
          )}
          <a
            href={info.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary inline-flex"
            title="在新标签页打开 GitHub Release 页面"
          >
            前往下载 v{info.latest}
          </a>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
        <div className="min-w-0">
          <p className="text-[12px] text-ink">自动检查更新</p>
          <p className="mt-0.5 text-[11px] text-faint">
            开启后由 Mook 服务端定期访问 GitHub 查询最新 Release，不上传任何数据
          </p>
        </div>
        <button
          role="switch"
          aria-checked={enabled}
          aria-label="自动检查更新"
          onClick={toggle}
          disabled={toggling || !info}
          title={enabled ? '点击关闭自动检查' : '点击开启自动检查'}
          className={`relative h-5 w-9 flex-none cursor-pointer rounded-full transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
            enabled ? 'bg-accent' : 'bg-line-strong'
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform duration-150 ${
              enabled ? 'translate-x-4' : ''
            }`}
          />
        </button>
      </div>
    </div>
  )
}
