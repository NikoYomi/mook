import { useEffect } from 'react'
import { withBase } from '../../api/base'
import { APP_VERSION } from '../../version'
import { useVersion } from '../../store/version'
import { useI18n } from '../../utils/i18n'
import {
  ArrowUpIcon,
  GithubIcon,
  KeyIcon,
  ShieldIcon,
  SparklesIcon,
  TerminalIcon,
} from '../../components/icons'
import { SettingsCard, SettingsHeader } from './ui'

export default function AboutTab() {
  const t = useI18n()
  const info = useVersion((s) => s.info)
  const loading = useVersion((s) => s.loading)
  const check = useVersion((s) => s.check)
  const autoCheck = useVersion((s) => s.autoCheck)
  const setAutoCheck = useVersion((s) => s.setAutoCheck)
  const hasUpdate = Boolean(info?.has_update && info?.latest)
  const current = info?.current ?? APP_VERSION

  useEffect(() => {
    if (!info && !loading && autoCheck) void check()
  }, [info, loading, check, autoCheck])

  return (
    <div className="space-y-4">
      <SettingsHeader
        title={t('about')}
        description="版本信息与项目说明"
        icon={<TerminalIcon size={17} />}
      />

      <SettingsCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-panel text-accent">
              <TerminalIcon size={20} />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-ink">Mook</h2>
              <p className="mt-0.5 text-[11px] text-faint">AI 驱动的自托管 SSH 终端</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <a
              href="https://github.com/NikoYomi/mook"
              target="_blank"
              rel="noopener noreferrer"
              title="Mook 开源项目地址"
              className="flex items-center gap-1.5 rounded-lg border border-line bg-canvas/40 px-2.5 py-1.5 text-[12px] text-soft transition-colors duration-150 hover:border-line-strong hover:text-ink"
            >
              <GithubIcon size={15} />
              v{current}
            </a>
            {hasUpdate ? (
              <a
                href={info?.release_url || 'https://github.com/NikoYomi/mook/releases'}
                target="_blank"
                rel="noopener noreferrer"
                title={`发现新版本 v${info?.latest}，点击前往 GitHub 查看`}
                className="flex items-center gap-1 rounded-full border border-accent/30 bg-accent-dim px-2.5 py-0.5 text-[11px] font-medium text-accent-bright transition-colors duration-150 hover:bg-accent/20"
              >
                <ArrowUpIcon size={11} /> 最新版本 v{info?.latest}
              </a>
            ) : info?.error ? (
              <button
                type="button"
                onClick={() => void check(true)}
                className="cursor-pointer text-[11px] text-faint underline-offset-2 transition-colors duration-150 hover:text-soft hover:underline"
                title={info.error}
              >
                检查更新失败，点击重试
              </button>
            ) : loading ? (
              <span className="text-[11px] text-faint">正在检查更新…</span>
            ) : info?.latest ? (
              <button
                type="button"
                onClick={() => void check(true)}
                disabled={loading}
                title="点击重新检查更新"
                className="cursor-pointer text-[11px] text-faint underline-offset-2 transition-colors duration-150 hover:text-soft hover:underline disabled:opacity-50"
              >
                {loading ? '正在检查更新…' : '已是最新版本 · 重新检查'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void check(true)}
                className="cursor-pointer text-[11px] text-faint transition-colors duration-150 hover:text-soft"
              >
                检查更新
              </button>
            )}
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line/70 pt-4">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-ink">自动检查更新</div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-soft">
              启动及每 6 小时检查一次 GitHub 最新版本；关闭后不再自动请求，仍可手动检查
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoCheck}
            aria-label="自动检查更新"
            onClick={() => {
              const next = !autoCheck
              setAutoCheck(next)
              if (next) void check(true)
            }}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 ring-1 ring-inset transition-colors duration-150 ${
              autoCheck ? 'bg-accent ring-accent' : 'bg-raise ring-line-strong'
            }`}
          >
            <span
              className={`block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                autoCheck ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </SettingsCard>

      <SettingsCard title="功能特性" icon={<SparklesIcon size={14} />}>
        <div className="grid grid-cols-1 gap-x-6 gap-y-2.5 min-[380px]:grid-cols-2">
          <div className="flex items-center gap-2.5 text-[12px] text-soft">
            <TerminalIcon size={15} className="shrink-0 text-accent" /> 支持多标签 SSH 终端
          </div>
          <div className="flex items-center gap-2.5 text-[12px] text-soft">
            <SparklesIcon size={15} className="shrink-0 text-accent" /> 支持常用指令
          </div>
          <div className="flex items-center gap-2.5 text-[12px] text-soft">
            <KeyIcon size={15} className="shrink-0 text-accent" /> 支持自定义 AI 助手
          </div>
          <div className="flex items-center gap-2.5 text-[12px] text-soft">
            <ShieldIcon size={15} className="shrink-0 text-accent" /> 支持备份与还原
          </div>
        </div>
      </SettingsCard>

      <SettingsCard>
        <p className="text-center text-[13px] font-medium text-ink">支持作者</p>
        <p className="mt-0.5 text-center text-[11px] text-faint">
          如果 Mook 对你有帮助，欢迎投喂作者呀！
        </p>
        <div className="mt-4 grid grid-cols-2 gap-6">
          <div className="flex flex-col items-center gap-1.5">
            <img
              src={withBase('/wechat-qr.png')}
              alt="微信赞赏码"
              className="w-40 max-w-full rounded-lg border border-line bg-canvas/40 p-2"
            />
            <p className="text-[11px] text-soft">微信</p>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <img
              src={withBase('/alipay-qr.png')}
              alt="支付宝收款码"
              className="w-40 max-w-full rounded-lg border border-line bg-canvas/40 p-2"
            />
            <p className="text-[11px] text-soft">支付宝</p>
          </div>
        </div>
      </SettingsCard>
    </div>
  )
}
