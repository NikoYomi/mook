import { withBase } from '../../api/base'
import { APP_VERSION } from '../../version'
import { GithubIcon, KeyIcon, ShieldIcon, SparklesIcon, TerminalIcon } from '../../components/icons'

export default function AboutTab() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-panel-2 text-accent">
            <TerminalIcon size={17} />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink">Mook</h2>
            <p className="text-[11px] text-faint">AI 驱动的自托管 SSH 终端</p>
          </div>
        </div>
        <a
          href="https://github.com/NikoYomi/mook"
          target="_blank"
          rel="noopener noreferrer"
          title="Mook 开源项目地址"
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] text-soft transition-colors duration-150 hover:text-ink"
        >
          <GithubIcon size={15} />
          v{APP_VERSION}
        </a>
      </div>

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

      <div className="border-t border-line pt-3">
        <p className="text-center text-xs font-medium text-ink">支持作者</p>
        <p className="mt-0.5 text-center text-[11px] text-faint">
          如果Mook对你有帮助，欢迎投喂作者呀！
        </p>
        <div className="mt-4 grid grid-cols-2 gap-6">
          <div className="flex flex-col items-center gap-1.5">
            <img
              src={withBase('/wechat-qr.png')}
              alt="微信赞赏码"
              className="w-40 rounded-md border border-line bg-canvas/40 p-2"
            />
            <p className="text-[11px] text-soft">微信</p>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <img
              src={withBase('/alipay-qr.png')}
              alt="支付宝收款码"
              className="w-40 rounded-md border border-line bg-canvas/40 p-2"
            />
            <p className="text-[11px] text-soft">支付宝</p>
          </div>
        </div>
      </div>
    </div>
  )
}
