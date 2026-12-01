import { useEffect, useState } from 'react'
import Modal from './Modal'
import AiMarkdown from './AiMarkdown'
import { useUpdate } from '../store/update'

// 「稍后提醒」只在本次浏览器会话内生效：下次打开 Mook 还会再提示一次
const LATER_KEY = 'mook.update.later'

function readLater(): string {
  try {
    return sessionStorage.getItem(LATER_KEY) ?? ''
  } catch {
    return ''
  }
}

function writeLater(version: string) {
  try {
    sessionStorage.setItem(LATER_KEY, version)
  } catch {
    /* 隐私模式下 sessionStorage 不可用：最多是本次会话内重复提示，可接受 */
  }
}

/**
 * 登录后自动检查新版本，有更新时弹窗提示。
 * 挂在 Workspace 里（只有登录后才渲染），整个应用只需要一份。
 */
export default function UpdateNotice() {
  const info = useUpdate((s) => s.info)
  const dismissed = useUpdate((s) => s.dismissed)
  const check = useUpdate((s) => s.check)
  const dismiss = useUpdate((s) => s.dismiss)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    void check().then((res) => {
      if (!res || !res.has_update || !res.latest) return
      if (res.latest === useUpdate.getState().dismissed) return
      if (res.latest === readLater()) return
      setOpen(true)
    })
  }, [check])

  if (!open || !info || !info.has_update || info.latest === dismissed) return null

  function later() {
    writeLater(info!.latest)
    setOpen(false)
  }

  return (
    <Modal
      open
      title={`发现新版本 v${info.latest}`}
      description={`当前版本 v${info.current}`}
      onClose={later}
    >
      <div className="space-y-4">
        {info.notes.trim() ? (
          <div className="max-h-64 overflow-y-auto rounded-lg border border-line bg-panel-2 p-3 text-[12px] text-soft">
            <AiMarkdown text={info.notes} />
          </div>
        ) : (
          <p className="text-[13px] text-soft">新版本已发布，可前往 GitHub 查看更新内容。</p>
        )}
        <p className="text-[11px] text-faint">
          Mook 不会自动升级。请按你的部署方式更新：Docker 重新拉取镜像，Windows / macOS / 飞牛 fnOS
          从 Release 页面下载新安装包。
        </p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            className="btn-ghost"
            onClick={() => {
              dismiss(info.latest)
              setOpen(false)
            }}
            title="不再为这个版本弹出提示（设置 → 关于 里仍可查看）"
          >
            此版本不再提示
          </button>
          <button className="btn-ghost" onClick={later} title="下次打开 Mook 时再提醒">
            稍后提醒
          </button>
          <a
            className="btn-primary"
            href={info.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={later}
            title="在新标签页打开 GitHub Release 页面"
          >
            查看新版本
          </a>
        </div>
      </div>
    </Modal>
  )
}
