import type { FormEvent } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, type AIHistoryEntry, type CustomProviderSetting } from '../../api/client'
import { useAi } from '../../store/ai'
import { formatDateTimeSeconds, friendlyModelName } from '../../utils/command'
import { AI_PROVIDERS, providerByBaseUrl } from '../../utils/aiProviders'
import {
  CheckCircleIcon,
  ChevronDownIcon,
  HistoryIcon,
  LoaderIcon,
  PencilIcon,
  SparklesIcon,
  XCircleIcon,
  XIcon,
} from '../../components/icons'
import { SettingsCard, SettingsHeader } from './ui'

function HistoryEntryRow({
  entry: h,
  onDelete,
}: {
  entry: AIHistoryEntry
  onDelete: (id: number) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const collapsible = h.prompt.length > 60 || h.prompt.includes('\n')
  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="chip border-accent/20 bg-accent-dim/60 text-accent-bright">
            {h.kind === 'command' ? '生成命令' : '日志分析'}
          </span>
          {h.context && (
            <span className="chip max-w-full truncate text-faint" title={h.context}>
              {h.context}
            </span>
          )}
          <span className="font-mono text-[11px] text-faint">
            {formatDateTimeSeconds(h.created_at)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onDelete(h.id)}
          className="icon-btn h-6 w-6 shrink-0 hover:text-danger"
          title="删除这条记录"
          aria-label="删除这条记录"
        >
          <XIcon size={12} />
        </button>
      </div>
      <p
        className={`mt-2 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-soft ${
          collapsible && !expanded ? 'line-clamp-2' : ''
        }`}
      >
        <span className="text-faint">提问：</span>
        {h.prompt}
      </p>
      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-medium text-faint transition-colors duration-150 hover:text-accent"
        >
          {expanded ? '收起' : '展开全文'}
          <ChevronDownIcon
            size={11}
            className={`transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
      )}
      <div className="mt-1.5 max-h-28 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-line/70 bg-panel-2/60 px-2.5 py-2 text-[12px] leading-relaxed text-soft">
        {h.response}
      </div>
    </div>
  )
}

interface Props {
  showToast: (msg: string, type?: 'ok' | 'err') => void
}

function unique(list: string[]): string[] {
  return Array.from(new Set(list.filter(Boolean)))
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').toLowerCase()
}

export default function AiTab({ showToast }: Props) {
  const [baseUrl, setBaseUrl] = useState('https://api.deepseek.com')
  const [model, setModel] = useState('deepseek-chat')
  const [apiKey, setApiKey] = useState('')
  const [hasKey, setHasKey] = useState(false)
  const [validated, setValidated] = useState(false)
  const [providerId, setProviderId] = useState('deepseek')
  const [customName, setCustomName] = useState('')
  const [liveModels, setLiveModels] = useState<string[]>([])
  const [customProviders, setCustomProviders] = useState<CustomProviderSetting[]>([])
  const [providerKeys, setProviderKeys] = useState<Record<string, boolean>>({})
  const [modelManual, setModelManual] = useState(false)
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsMsg, setModelsMsg] = useState('')
  const [modelsOk, setModelsOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [history, setHistory] = useState<AIHistoryEntry[]>([])
  const [historyTotal, setHistoryTotal] = useState(0)
  const [historyLoading, setHistoryLoading] = useState(false)
  const modelsSeq = useRef(0)

  const refreshAi = useAi((s) => s.refresh)
  const provider = useMemo(() => AI_PROVIDERS.find((p) => p.id === providerId), [providerId])

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true)
    try {
      const res = await api.listAIHistory(50, 0)
      setHistory(res.entries)
      setHistoryTotal(res.total)
    } catch {
      /* 历史读取失败不影响配置表单 */
    } finally {
      setHistoryLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  async function handleDeleteHistory(id: number) {
    try {
      await api.deleteAIHistory(id)
      setHistory((prev) => prev.filter((x) => x.id !== id))
      setHistoryTotal((n) => Math.max(0, n - 1))
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败', 'err')
    }
  }

  async function handleClearHistory() {
    if (!window.confirm('确定清空全部 AI 沟通历史吗？此操作不可恢复。')) return
    try {
      await api.clearAIHistory()
      setHistory([])
      setHistoryTotal(0)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '清空失败', 'err')
    }
  }

  // 切换厂商（baseUrl 变化）时，按该厂商已存的密钥状态更新「已配置」标识
  useEffect(() => {
    setHasKey(providerKeys[normalizeBaseUrl(baseUrl)] ?? false)
  }, [baseUrl, providerKeys])

  // 打开设置弹窗（组件挂载）时加载 AI 设置
  useEffect(() => {
    api
      .getAiSettings()
      .then((s) => {
        setBaseUrl(s.base_url)
        setModel(s.model)
        setHasKey(s.has_api_key)
        setProviderKeys(s.provider_keys ?? {})
        setValidated(s.validated)
        setCustomProviders(s.custom_providers ?? [])
        const p = providerByBaseUrl(s.base_url)
        const saved = (s.custom_providers ?? []).find(
          (c) => c.base_url.trim().replace(/\/+$/, '') === s.base_url.trim().replace(/\/+$/, ''),
        )
        if (p) {
          setProviderId(p.id)
          setModelManual(false)
        } else if (saved) {
          setCustomName(saved.name)
          setProviderId(`custom:${saved.name}`)
          setModelManual(true)
        } else {
          setProviderId('custom')
          setModelManual(true)
        }
      })
      .catch((err) => showToast(err instanceof Error ? err.message : '读取设置失败', 'err'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const providerOptions = useMemo(() => {
    const builtin = AI_PROVIDERS.map((p) => ({ id: p.id, name: p.name, baseUrl: p.baseUrl, models: p.models }))
    const saved = customProviders.map((c) => ({
      id: `custom:${c.name}`,
      name: `${c.name}`,
      baseUrl: c.base_url,
      models: c.model ? [c.model] : [],
    }))
    return [...builtin, ...saved]
  }, [customProviders])

  function selectProvider(id: string) {
    modelsSeq.current++
    setProviderId(id)
    setLiveModels([])
    setModelsMsg('')
    setModelsOk(false)
    setModelsLoading(false)
    if (id.startsWith('custom:')) {
      const c = customProviders.find((x) => x.name === id.slice('custom:'.length))
      if (c) {
        setCustomName(c.name)
        setBaseUrl(c.base_url)
        if (c.model) setModel(c.model)
      }
      setModelManual(true)
      return
    }
    const p = AI_PROVIDERS.find((x) => x.id === id)
    if (p) {
      setBaseUrl(p.baseUrl)
      setCustomName('')
      setModelManual(id === 'custom')
      if (p.models.length > 0) setModel(p.models[0])
    }
  }

  async function fetchModels() {
    const seq = ++modelsSeq.current
    setModelsLoading(true)
    setModelsMsg('')
    setModelsOk(false)
    try {
      const res = await api.listModels(baseUrl.trim(), apiKey.trim())
      if (seq !== modelsSeq.current) return
      if (res.models.length === 0) {
        setLiveModels([])
        setModelsOk(false)
        setModelsMsg('接口未返回可用模型，请检查 API Key 或接口地址')
      } else {
        setLiveModels(res.models)
        setModelsOk(true)
        setModelManual(false)
        if (!res.models.includes(model)) setModel(res.models[0])
        setModelsMsg(`获取到 ${res.models.length} 个可用模型`)
      }
    } catch (err) {
      if (seq !== modelsSeq.current) return
      setLiveModels([])
      setModelsOk(false)
      if (err instanceof DOMException && err.name === 'AbortError') {
        setModelsMsg('获取模型超时，请检查接口地址与网络')
        return
      }
      const raw = err instanceof Error ? err.message.replace(/^获取模型列表失败：/, '') : '获取模型列表失败'
      setModelsMsg(raw.replace(/\*\*\*\*[A-Za-z0-9_-]*\*\*\*\*/g, '（推测为密钥无效）') || '获取模型列表失败')
    } finally {
      if (seq === modelsSeq.current) setModelsLoading(false)
    }
  }

  // 输入 API Key（或切换厂商/接口地址，本地 Ollama 无需密钥，或该厂商已存密钥）后自动拉取模型
  useEffect(() => {
    if (!baseUrl.trim()) return
    const hasStoredKey = providerKeys[normalizeBaseUrl(baseUrl)] ?? false
    if (!apiKey.trim() && !hasStoredKey && provider?.id !== 'ollama') return
    const t = setTimeout(() => {
      fetchModels()
    }, 600)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, baseUrl, providerId, providerKeys])

  const modelOptions = useMemo(() => unique([...liveModels, model]), [liveModels, model])

  const providerLabel = useMemo(() => {
    const p = providerOptions.find((x) => x.id === providerId)
    if (p) return p.name
    if (providerId === 'custom' || providerId.startsWith('custom:')) return customName || '自定义'
    return providerId
  }, [providerOptions, providerId, customName])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const providerIdToSave = providerId.startsWith('custom:') ? 'custom' : providerId
      const customNameToSave = providerIdToSave === 'custom' ? customName.trim() : ''
      const res = await api.saveAiSettings({
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: apiKey.trim(),
        provider_id: providerIdToSave,
        custom_name: customNameToSave,
      })
      setHasKey(Boolean(apiKey.trim()) || hasKey)
      setApiKey('')
      setValidated(res.validated)
      if (res.validated) {
        setEditing(false)
        showToast('设置已保存，密钥验证通过')
        if (apiKey.trim()) {
          setProviderKeys((prev) => ({ ...prev, [normalizeBaseUrl(baseUrl)]: true }))
        }
        if (customNameToSave) {
          setCustomName(customNameToSave)
          const updated = await api.getAiSettings()
          setCustomProviders(updated.custom_providers ?? [])
          setProviderKeys(updated.provider_keys ?? {})
          setProviderId(`custom:${customNameToSave}`)
        }
      } else {
        const noKey = !hasKey && !apiKey.trim()
        showToast(
          noKey
            ? '尚未配置 API Key，请填写后保存以启用 AI'
            : res.error || '密钥未通过验证，请检查 API Key / 接口地址 / 模型',
          'err',
        )
      }
      await refreshAi()
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <SettingsHeader
        title="AI 助手"
        description="配置 OpenAI 兼容接口，用于生成常用命令与分析日志"
        icon={<SparklesIcon size={17} />}
      />

      {validated && !editing ? (
        <SettingsCard>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-dim text-accent ring-1 ring-accent/15">
                <SparklesIcon size={18} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-semibold text-ink">AI 助手已启用</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent-dim px-2 py-0.5 text-[11px] font-medium text-accent-bright">
                    <CheckCircleIcon size={11} /> 已验证
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-soft">
                  {providerLabel} · {model}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="btn-ghost shrink-0"
              title="修改 AI 配置"
            >
              <PencilIcon size={14} /> 修改配置
            </button>
          </div>
          <dl className="mt-4 grid grid-cols-1 gap-2 border-t border-line/70 pt-4 sm:grid-cols-2">
            <div className="min-w-0 rounded-lg border border-line/70 bg-panel/60 px-3 py-2">
              <dt className="text-[11px] text-faint">厂商</dt>
              <dd className="mt-0.5 truncate text-[12px] font-medium text-ink">{providerLabel}</dd>
            </div>
            <div className="min-w-0 rounded-lg border border-line/70 bg-panel/60 px-3 py-2">
              <dt className="text-[11px] text-faint">模型</dt>
              <dd className="mt-0.5 truncate font-mono text-[12px] font-medium text-ink" title={model}>
                {model}
              </dd>
            </div>
            <div className="min-w-0 rounded-lg border border-line/70 bg-panel/60 px-3 py-2 sm:col-span-2">
              <dt className="text-[11px] text-faint">接口地址</dt>
              <dd className="mt-0.5 truncate font-mono text-[12px] text-ink" title={baseUrl}>
                {baseUrl}
              </dd>
            </div>
          </dl>
        </SettingsCard>
      ) : (
        <>
          <div
            className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
              validated ? 'border-accent/25 bg-accent-dim/60' : 'border-line bg-panel-2/50'
            }`}
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                validated ? 'bg-accent/15 text-accent' : 'bg-panel text-faint'
              }`}
            >
              {validated ? <CheckCircleIcon size={16} /> : <XCircleIcon size={16} />}
            </span>
            <div className="min-w-0">
              <div
                className={`text-[13px] font-medium ${
                  validated ? 'text-accent-bright' : 'text-soft'
                }`}
              >
                {validated ? 'AI 已启用' : 'AI 未启用'}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-soft">
                {validated
                  ? `当前状态：已验证 · ${
                      providerId === 'custom' && customName
                        ? customName
                        : model
                          ? friendlyModelName(model)
                          : 'AI 已启用'
                    }`
                  : '当前状态：未启用 · 填写 API Key 并保存后即可使用'}
              </div>
            </div>
          </div>

          <SettingsCard>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <span className="label">选择厂商</span>
                  <select
                    value={providerId}
                    onChange={(e) => selectProvider(e.target.value)}
                    className="input cursor-pointer font-mono"
                  >
                    {providerOptions.map((p) => (
                      <option key={p.id} value={p.id} className="bg-panel text-ink">
                        {p.name}
                        {p.id.startsWith('custom:') ? '（自定义）' : ''}
                      </option>
                    ))}
                  </select>
                  {(providerId === 'custom' || providerId.startsWith('custom:')) && (
                    <input
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      className="input mt-2 font-mono"
                      placeholder="自定义厂商名称"
                    />
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="label">模型</span>
                    <button
                      type="button"
                      onClick={fetchModels}
                      disabled={modelsLoading}
                      title="从当前 AI 服务获取可用模型列表"
                      className="mb-1.5 cursor-pointer text-[11px] font-medium text-accent-bright hover:text-accent disabled:opacity-50"
                    >
                      {modelsLoading ? '获取中…' : '获取可用模型'}
                    </button>
                  </div>
                  {modelManual ? (
                    <input
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      className="input font-mono"
                      placeholder="手动输入模型名"
                    />
                  ) : (
                    <select
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      className="input cursor-pointer font-mono"
                    >
                      {modelOptions.map((m) => (
                        <option key={m} value={m} className="bg-panel text-ink">
                          {m}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <span
                  className={`text-[11px] ${
                    modelsLoading
                      ? 'text-faint'
                      : modelsMsg
                        ? modelsOk
                          ? 'text-accent-bright'
                          : 'text-danger'
                        : 'text-faint'
                  }`}
                >
                  {modelsLoading
                    ? '获取模型列表中…'
                    : modelsMsg ||
                      (liveModels.length > 0
                        ? `${liveModels.length} 个可用模型`
                        : '填写 API Key 后自动获取该密钥支持的模型')}
                </span>
              </div>

              <label className="block">
                <span className="label">接口地址（Base URL）</span>
                <input
                  value={baseUrl}
                  onChange={(e) => {
                    setBaseUrl(e.target.value)
                    const p = providerByBaseUrl(e.target.value)
                    if (p) setProviderId(p.id)
                  }}
                  className="input font-mono"
                  placeholder="https://api.deepseek.com"
                />
              </label>

              <label className="block">
                <span className="label flex items-center gap-1.5">
                  API Key
                  {hasKey && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent-dim px-2 py-0.5 text-[11px] font-normal text-accent-bright">
                      <CheckCircleIcon size={11} /> 已配置
                    </span>
                  )}
                </span>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="input font-mono"
                  placeholder={hasKey ? '••••••••（留空则不修改）' : 'sk-...'}
                  autoComplete="off"
                />
              </label>

              {/* 保存按钮始终可见：即使模型列表拉取失败/为空也能保存配置 */}
              <div className="flex items-center justify-between gap-3 border-t border-line/70 pt-4">
                <span className="text-[11px] text-faint">保存后会自动验证密钥与模型</span>
                <div className="flex items-center gap-2">
                  {validated && (
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="btn-ghost"
                      title="取消修改，返回概览"
                    >
                      取消
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={busy || modelsLoading}
                    className="btn-primary"
                    title="保存 AI 设置并验证连接"
                  >
                    {busy ? (
                      <>
                        <LoaderIcon size={14} className="animate-spin" /> 保存并验证中…
                      </>
                    ) : (
                      '保存设置'
                    )}
                  </button>
                </div>
              </div>
            </form>
          </SettingsCard>
        </>
      )}

      <SettingsCard
        title="AI 沟通历史"
        description="最近的日志分析与命令生成记录"
        icon={<HistoryIcon size={14} />}
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] text-faint">共 {historyTotal} 条</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={historyLoading}
              className="cursor-pointer rounded-md px-2 py-1 text-[11px] text-soft transition-colors duration-150 hover:bg-panel hover:text-ink disabled:opacity-50"
              title="刷新历史记录"
            >
              {historyLoading ? '加载中…' : '刷新'}
            </button>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClearHistory()}
                className="cursor-pointer rounded-md px-2 py-1 text-[11px] text-danger transition-colors duration-150 hover:bg-danger-dim"
                title="清空全部 AI 历史"
              >
                清空
              </button>
            )}
          </div>
        </div>

        {historyLoading && history.length === 0 ? (
          <p className="py-6 text-center text-xs text-faint">正在加载历史记录…</p>
        ) : history.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong py-8 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-panel text-faint">
              <HistoryIcon size={18} />
            </span>
            <p className="text-[12px] text-faint">暂无 AI 沟通记录</p>
            <p className="text-[11px] text-faint">
              在终端右侧 AI 面板分析日志，或在常用命令中生成命令后，会记录在这里
            </p>
          </div>
        ) : (
          <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
            {history.map((h) => (
              <HistoryEntryRow
                key={h.id}
                entry={h}
                onDelete={(id) => void handleDeleteHistory(id)}
              />
            ))}
          </div>
        )}
      </SettingsCard>
    </div>
  )
}
