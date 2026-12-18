import { withBase } from '../../api/base'
import { APP_VERSION } from '../../version'
import { useI18n } from '../../utils/i18n'
import { GithubIcon, KeyIcon, ShieldIcon, SparklesIcon, TerminalIcon } from '../../components/icons'
import { SettingsCard, SettingsHeader } from './ui'

export default function AboutTab() {
  const t = useI18n()
  return (
    <div className="space-y-5">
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
          <a
            href="https://github.com/NikoYomi/mook"
            target="_blank"
            rel="noopener noreferrer"
            title="Mook 开源项目地址"
            className="flex items-center gap-1.5 rounded-lg border border-line bg-canvas/40 px-2.5 py-1.5 text-[12px] text-soft transition-colors duration-150 hover:border-line-strong hover:text-ink"
          >
            <GithubIcon size={15} />
            v{APP_VERSION}
          </a>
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
