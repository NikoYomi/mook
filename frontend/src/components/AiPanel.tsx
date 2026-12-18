import { useEffect, useRef } from 'react'
import { api } from '../api/client'
import { useAiPanel, panelKey } from '../store/aiPanel'
import AiMarkdown from './AiMarkdown'
import { AlertIcon, LoaderIcon, SparklesIcon } from './icons'

interface Props {
  onRun?: (command: string) => void
  // 当前激活的终端标签 key：每个标签拥有独立的 AI 对话，切换标签时跟随变化
  ownerKey: number | null
  // 当前标签对应的服务器名，随对话历史一起保存便于回看
  serverName?: string
}

export default function AiPanel({ onRun, ownerKey, serverName }: Props) {
  const key = panelKey(ownerKey)
  const input = useAiPanel((s) => s.byKey[key]?.input ?? '')
  const output = useAiPanel((s) => s.byKey[key]?.output ?? '')
  const error = useAiPanel((s) => s.byKey[key]?.error ?? '')
  const busy = useAiPanel((s) => s.byKey[key]?.busy ?? false)
  const setState = useAiPanel((s) => s.setState)
  const abortRef = useRef<AbortController | null>(null)

  // 切换标签/关闭面板时取消进行中的分析请求，避免旧响应回写
  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort()
        abortRef.current = null
        const cur = useAiPanel.getState().byKey[panelKey(ownerKey)]
        if (cur) setState(ownerKey, { busy: false })
      }
    }
  }, [ownerKey, setState])

  async function run() {
    setState(ownerKey, { error: '', output: '' })
    if (!input.trim()) {
      setState(ownerKey, { error: '请先粘贴日志或命令输出' })
      return
    }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setState(ownerKey, { busy: true })
    try {
      const res = await api.aiAnalyze(input, controller.signal, serverName)
      if (controller.signal.aborted) return
      setState(ownerKey, { output: res.result })
    } catch (err) {
      if (controller.signal.aborted) return
      setState(ownerKey, { error: err instanceof Error ? err.message : '调用失败' })
    } finally {
      if (!controller.signal.aborted) setState(ownerKey, { busy: false })
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <SparklesIcon size={15} className="text-accent" />
          Mook AI助手
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3">
        <textarea
          value={input}
          onChange={(e) => setState(ownerKey, { input: e.target.value })}
          rows={7}
          className="input flex-none resize-none font-mono text-base leading-relaxed sm:text-xs"
          placeholder="例如：我运行xx命令，现在输出（粘贴输出），这是什么问题，如何解决？"
        />
        <button
          onClick={run}
          disabled={busy}
          className="btn-primary w-full flex-none"
          title="让 AI 分析输入的内容并给出诊断与建议"
        >
          {busy ? (
            <>
              <LoaderIcon size={14} className="animate-spin" />
              分析中…
            </>
          ) : (
            <>
              <SparklesIcon size={14} /> 开始分析
            </>
          )}
        </button>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-dim px-3 py-2 text-xs text-danger">
            <AlertIcon size={14} className="mt-0.5 shrink-0 text-danger" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-canvas/60">
          <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-faint">
              {busy ? '处理中' : output ? '结果' : '输出'}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {busy ? (
              <div className="flex h-full items-center justify-center gap-2 text-xs text-faint">
                <LoaderIcon size={14} className="animate-spin text-accent" />
                正在调用 AI…
              </div>
            ) : output ? (
              <AiMarkdown text={output} onSend={(cmd) => onRun?.(cmd)} />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-2 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-dim text-accent ring-1 ring-accent/20">
                  <SparklesIcon size={18} />
                </span>
                <div>
                  <p className="text-xs font-medium text-soft">粘贴日志或命令输出</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-faint">
                    AI 会分析原因并给出可执行的修复建议
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {['这段报错是什么意思？', '分析 nginx 访问日志', '这个命令为什么失败？'].map((ex) => (
                    <button
                      key={ex}
                      onClick={() => setState(ownerKey, { input: ex, error: '' })}
                      className="cursor-pointer rounded-full border border-line bg-panel-2 px-2.5 py-1 text-[11px] text-soft transition-colors duration-150 hover:border-line-strong hover:text-ink"
                      title="填入示例"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}