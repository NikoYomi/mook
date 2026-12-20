import { withBase } from './base'

export interface Server {
  id: number
  name: string
  host: string
  port: number
  username: string
  auth_type: 'password' | 'key'
  tags: string[]
  created_at: string
  updated_at: string
  last_connected_at: string
  sort_order: number
}

export interface ServerInput {
  name: string
  host: string
  port: number
  username: string
  auth_type: 'password' | 'key'
  password?: string
  private_key?: string
  tags: string[]
}

export interface AiSettings {
  base_url: string
  model: string
  has_api_key: boolean
  validated: boolean
  custom_providers: CustomProviderSetting[]
  provider_keys?: Record<string, boolean>
}

export interface CustomProviderSetting {
  name: string
  base_url: string
  model: string
  has_api_key: boolean
}

export interface SaveAiResult {
  ok: boolean
  validated: boolean
  error?: string
}

export interface FileEntry {
  name: string
  path: string
  is_dir: boolean
  size: number
  mod_time: string
  mode: string
}

export interface FileListResult {
  path: string
  entries: FileEntry[]
}

export interface BackupServerItem {
  name: string
  host: string
  port: number
  username: string
  auth_type: 'password' | 'key'
  password?: string
  private_key?: string
  password_enc?: string
  private_key_enc?: string
  tags?: string[]
}

export interface BackupData {
  version: number
  exported_at?: string
  servers: BackupServerItem[]
  settings: Record<string, string>
  common_commands?: CommonCommandItem[]
}

export interface CommonCommandItem {
  id: string
  name: string
  command: string
  category?: string
  usage_count?: number
  pinned?: boolean
  scope?: 'all' | 'hosts'
  server_ids?: number[]
}

export interface CommandPayload {
  name?: string
  command?: string
  category?: string
  pinned?: boolean
  scope?: 'all' | 'hosts'
  server_ids?: number[]
}

export interface ServerStats {
  latency_ms: number
  cores: number
  cpu_percent: number
  load1: number
  load5: number
  load15: number
  mem_total: number
  mem_used: number
  disk_total: number
  disk_used: number
  ts: number
}

/** 外部 agent 访问密钥（明文只在创建时返回一次） */
export interface ApiKey {
  id: number
  name: string
  prefix: string
  scopes: string[]
  created_at: string
  last_used_at: string
  expires_at: string
  revoked: boolean
}

/** 可授权的权限项（由后端给出，前端据此渲染勾选框） */
export interface ApiKeyScopeDef {
  key: string
  label: string
  description: string
  dangerous: boolean
}

export interface CreateApiKeyResult {
  key: ApiKey
  plaintext: string
}

/** 版本检查结果（GET /api/version） */
export interface VersionInfo {
  current: string
  latest: string
  has_update: boolean
  release_url?: string
  published_at?: string
  release_notes?: string
  checked_at: number
  error?: string
}

/** Agent 审计日志条目 */
export interface AuditLogEntry {
  id: number
  key_id: number
  key_name: string
  key_prefix: string
  action: string
  server_id: number
  server_name: string
  detail: string
  status: 'ok' | 'error'
  error?: string
  duration_ms: number
  created_at: string
}

export interface AuditListResult {
  entries: AuditLogEntry[]
  total: number
  limit: number
  offset: number
}

/** 持久化的 AI 对话历史条目 */
export interface AIHistoryEntry {
  id: number
  kind: 'analyze' | 'command' | string
  context: string
  prompt: string
  response: string
  created_at: string
}

export interface AIHistoryListResult {
  entries: AIHistoryEntry[]
  total: number
  limit: number
  offset: number
}

/** Agent 配对授权请求（/api/pair/{code}） */
export interface PairRequestInfo {
  client_name: string
  scopes: string[]
  status: string
  expires_at: string
  expires_in: number
}

async function doRequest<T>(path: string, options: RequestInit): Promise<T> {
  const res = await fetch(withBase(path), {
    credentials: 'same-origin',
    ...options,
  })
  if (!res.ok) {
    if (
      res.status === 401 &&
      !path.startsWith('/api/login') &&
      !path.startsWith('/api/setup')
    ) {
      // 会话过期/失效：通知 auth store 清空登录态，RequireAuth 会跳转到登录页
      window.dispatchEvent(new Event('mook:unauthorized'))
    }
    let msg = `请求失败 (${res.status})`
    try {
      const data = await res.json()
      if (data && data.error) msg = data.error
    } catch {
      /* 忽略解析错误 */
    }
    throw new Error(msg)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  return doRequest<T>(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
}

function requestRaw<T>(path: string, options: RequestInit = {}): Promise<T> {
  return doRequest<T>(path, options)
}

export const api = {
  setupStatus: () => request<{ setup_required: boolean }>('/api/setup/status'),
  setup: (password: string) => request<{ ok: boolean }>('/api/setup', { method: 'POST', body: JSON.stringify({ password }) }),
  login: (password: string) =>
    request<{ ok: boolean; username: string }>('/api/login', { method: 'POST', body: JSON.stringify({ password }) }),
  logout: () => request<{ ok: boolean }>('/api/logout', { method: 'POST' }),
  me: () => request<{ username: string }>('/api/me'),

  listServers: () => request<Server[]>('/api/servers'),
  reorderServers: (ids: number[]) =>
    request<{ ok: boolean }>('/api/servers/reorder', { method: 'PUT', body: JSON.stringify({ ids }) }),
  createServer: (s: ServerInput) => request<Server>('/api/servers', { method: 'POST', body: JSON.stringify(s) }),
  updateServer: (id: number, s: ServerInput) => request<Server>(`/api/servers/${id}`, { method: 'PUT', body: JSON.stringify(s) }),
  deleteServer: (id: number) => request<{ ok: boolean }>(`/api/servers/${id}`, { method: 'DELETE' }),

  getAiSettings: () => request<AiSettings>('/api/settings/ai'),
  saveAiSettings: (s: { base_url: string; model: string; api_key: string; provider_id: string; custom_name: string }) =>
    request<SaveAiResult>('/api/settings/ai', { method: 'POST', body: JSON.stringify(s) }),

  aiCommand: (prompt: string, context?: string) =>
    request<{ result: string }>('/api/ai/command', { method: 'POST', body: JSON.stringify({ prompt, context }) }),
  aiAnalyze: (content: string, signal?: AbortSignal, context?: string) =>
    request<{ result: string }>('/api/ai/analyze', { method: 'POST', body: JSON.stringify({ content, context }), signal }),

  // ---- AI 对话历史 ----
  listAIHistory: (limit = 50, offset = 0) =>
    request<AIHistoryListResult>(`/api/ai/history?limit=${limit}&offset=${offset}`),
  deleteAIHistory: (id: number) => request<{ ok: boolean }>(`/api/ai/history/${id}`, { method: 'DELETE' }),
  clearAIHistory: () => request<{ ok: boolean }>('/api/ai/history', { method: 'DELETE' }),

  // ---- 版本检查 ----
  checkVersion: (force = false) => request<VersionInfo>(`/api/version${force ? '?force=1' : ''}`),

  // ---- Agent 审计日志 ----
  listAudit: (params: { limit?: number; offset?: number; server_id?: number; action?: string; q?: string }) => {
    const qs = new URLSearchParams()
    if (params.limit != null) qs.set('limit', String(params.limit))
    if (params.offset != null) qs.set('offset', String(params.offset))
    if (params.server_id) qs.set('server_id', String(params.server_id))
    if (params.action) qs.set('action', params.action)
    if (params.q) qs.set('q', params.q)
    const s = qs.toString()
    return request<AuditListResult>(`/api/audit${s ? `?${s}` : ''}`)
  },
  clearAudit: () => request<{ ok: boolean }>('/api/audit', { method: 'DELETE' }),

  // ---- SFTP 文件管理 ----
  listFiles: (serverId: number, dir: string) =>
    request<FileListResult>(`/api/servers/${serverId}/files?path=${encodeURIComponent(dir)}`),
  downloadUrl: (serverId: number, filePath: string) =>
    withBase(`/api/servers/${serverId}/files/download?path=${encodeURIComponent(filePath)}`),
  uploadFile: (serverId: number, dir: string, file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return requestRaw<{ ok: boolean; path: string }>(
      `/api/servers/${serverId}/files/upload?dir=${encodeURIComponent(dir)}`,
      { method: 'POST', body: fd },
    )
  },
  mkdir: (serverId: number, path: string) =>
    request<{ ok: boolean }>(`/api/servers/${serverId}/files/mkdir`, { method: 'POST', body: JSON.stringify({ path }) }),
  rename: (serverId: number, old_path: string, new_path: string) =>
    request<{ ok: boolean }>(`/api/servers/${serverId}/files/rename`, { method: 'POST', body: JSON.stringify({ old_path, new_path }) }),
  remove: (serverId: number, path: string) =>
    request<{ ok: boolean }>(`/api/servers/${serverId}/files/remove`, { method: 'POST', body: JSON.stringify({ path }) }),

  // ---- 服务器实时状态 ----
  serverStats: (id: number) => request<ServerStats>(`/api/servers/${id}/stats`),

  // ---- 常用命令（持久化于服务端 /data）----
  listCommands: (serverId?: number) =>
    request<CommonCommandItem[]>(`/api/commands${serverId ? `?server_id=${serverId}` : ''}`),
  saveCommands: (commands: CommonCommandItem[]) =>
    request<{ ok: boolean }>('/api/commands', { method: 'PUT', body: JSON.stringify(commands) }),
  createCommand: (c: CommandPayload) =>
    request<{ command: CommonCommandItem }>('/api/commands', { method: 'POST', body: JSON.stringify(c) }),
  updateCommand: (id: string, c: CommandPayload) =>
    request<{ command: CommonCommandItem }>(`/api/commands/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(c),
    }),
  deleteCommand: (id: string) =>
    request<{ ok: boolean }>(`/api/commands/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  useCommand: (id: string) =>
    request<{ ok: boolean }>(`/api/commands/${encodeURIComponent(id)}/use`, { method: 'POST' }),

  // ---- 账户 ----
  changeUsername: (username: string) =>
    request<{ ok: boolean; username: string }>('/api/me/username', { method: 'POST', body: JSON.stringify({ username }) }),
  verifyPassword: (password: string) =>
    request<{ ok: boolean }>('/api/me/verify-password', { method: 'POST', body: JSON.stringify({ password }) }),
  changePassword: (old_password: string, new_password: string) =>
    request<{ ok: boolean }>('/api/me/password', { method: 'POST', body: JSON.stringify({ old_password, new_password }) }),

  // ---- 备份与还原 ----
  getBackup: () => request<BackupData>('/api/backup'),
  exportBackup: (password: string) =>
    request<{ data: string }>('/api/backup/export', { method: 'POST', body: JSON.stringify({ password }) }),
  restoreBackup: (data: BackupData | { password: string; data: string }) =>
    request<{ ok: boolean; servers_restored: number }>('/api/backup/restore', { method: 'POST', body: JSON.stringify(data) }),

  // ---- AI 模型列表 ----
  listModels: (base_url: string, api_key: string) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    // POST body 传递 api_key，避免密钥出现在 URL/查询串中（GET 仍向后兼容）
    return request<{ models: string[] }>('/api/ai/models', {
      method: 'POST',
      body: JSON.stringify({ base_url, api_key }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer))
  },

  // ---- 外部 agent 访问密钥 ----
  listKeyScopes: () => request<ApiKeyScopeDef[]>('/api/keys/scopes'),
  listKeys: () => request<ApiKey[]>('/api/keys'),
  createKey: (name: string, scopes: string[], expires_in_days: number) =>
    request<CreateApiKeyResult>('/api/keys', {
      method: 'POST',
      body: JSON.stringify({ name, scopes, expires_in_days }),
    }),
  revokeKey: (id: number) => request<{ ok: boolean }>(`/api/keys/${id}/revoke`, { method: 'POST' }),
  deleteKey: (id: number) => request<{ ok: boolean }>(`/api/keys/${id}`, { method: 'DELETE' }),

  // ---- Agent 配对授权 ----
  getPairRequest: (code: string) => request<PairRequestInfo>(`/api/pair/${encodeURIComponent(code)}`),
  approvePair: (
    code: string,
    body: { name: string; scopes: string[]; expires_in_days: number },
  ) =>
    request<{ ok: boolean; key: ApiKey }>(`/api/pair/${encodeURIComponent(code)}/approve`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  denyPair: (code: string) =>
    request<{ ok: boolean }>(`/api/pair/${encodeURIComponent(code)}/deny`, { method: 'POST' }),
}
