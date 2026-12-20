import Modal from './Modal'
import AiMarkdown from './AiMarkdown'
import type { VersionInfo } from '../api/client'
import { ArrowUpIcon, GithubIcon } from './icons'

const IGNORE_KEY = 'mook.update.ignored'
const SNOOZE_KEY = 'mook.update.snoozed'

export function isUpdateIgnored(version: string): boolean {
  try {
    return localStorage.getItem(IGNORE_KEY) === version
  } catch {
    return false
  }
}

export function isUpdateSnoozed(version: string): boolean {
  try {
    return sessionStorage.getItem(SNOOZE_KEY) === version
  } catch {
    return false
  }
}

export function ignoreUpdateVersion(version: string) {
  try {
    localStorage.setItem(IGNORE_KEY, version)
  } catch {
    /* ignore */
  }
}

export function snoozeUpdateVersion(version: string) {
  try {
    sessionStorage.setItem(SNOOZE_KEY, version)
  } catch {
    /* ignore */
  }
}

export default function UpdateNotice({
  info,
  onClose,
  onSnooze,
  onIgnore,
}: {
  info: VersionInfo
  onClose: () => void
  onSnooze: () => void
  onIgnore: () => void
}) {
  const url = info.release_url || 'https://github.com/NikoYomi/mook/releases'
  return (
    <Modal
      open
      title={`发现新版本 v${info.latest}`}
      description="GitHub 上已发布新的 Mook 版本"
      onClose={onClose}
      width="lg"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-center gap-4 rounded-xl border border-accent/25 bg-accent-dim/50 px-4 py-4">
          <div className="text-center">
            <div className="text-[11px] text-faint">当前版本</div>
            <div className="mt-0.5 font-mono text-[15px] font-semibold text-soft">v{info.current}</div>
          </div>
          <ArrowUpIcon size={16} className="text-accent" />
          <div className="text-center">
            <div className="text-[11px] text-faint">最新版本</div>
            <div className="mt-0.5 font-mono text-[15px] font-semibold text-accent-bright">
              v{info.latest}
            </div>
          </div>
        </div>
        <p className="text-[12px] leading-relaxed text-soft">
          {info.published_at ? `发布时间：${info.published_at.slice(0, 10)}。` : ''}
          {info.release_notes
            ? 'Docker 用户拉取新镜像即可升级，也可以前往 GitHub Release 查看安装包。'
            : '本次更新内容与安装包请前往 GitHub Release 查看；Docker 用户拉取新镜像即可升级。'}
        </p>
        {info.release_notes ? (
          <div className="rounded-xl border border-line bg-panel-2/50 p-3">
            <div className="mb-1.5 text-[11px] font-medium text-faint">更新内容</div>
            <div className="max-h-64 overflow-y-auto pr-1">
              <AiMarkdown text={info.release_notes} />
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/70 pt-4">
          <button
            type="button"
            className="btn-ghost"
            onClick={onIgnore}
            title={`不再提示 v${info.latest}`}
          >
            此版本不再提示
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={onSnooze}
            title="本次浏览器会话不再提示"
          >
            稍后提醒
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary"
            onClick={onClose}
            title="前往 GitHub 查看新版本"
          >
            <GithubIcon size={14} /> 查看新版本
          </a>
        </div>
      </div>
    </Modal>
  )
}
