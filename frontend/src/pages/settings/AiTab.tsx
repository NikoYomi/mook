import type { FormEvent } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type CustomProviderSetting } from '../../api/client'
import { useAi } from '../../store/ai'
import { friendlyModelName } from '../../utils/command'
import { AI_PROVIDERS, providerByBaseUrl } from '../../utils/aiProviders'
import { CheckCircleIcon, LoaderIcon, SparklesIcon, XCircleIcon } from '../../components/icons'
import { SettingsCard, SettingsHeader } from './ui'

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
  const modelsSeq = useRef(0)

  const refreshAi = useAi((s) => s.refresh)
  const provider = useMemo(() => AI_PROVIDERS.find((p) => p.id === providerId), [providerId])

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
    <div className="space-y-5">
      <SettingsHeader
        title="AI 助手"
        description="配置 OpenAI 兼容接口，用于生成常用命令与分析日志"
        icon={<SparklesIcon size={17} />}
      />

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
        </form>
      </SettingsCard>
    </div>
  )
}
