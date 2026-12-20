/** 从代码块内容中清理出真实命令：去空行/注释/提示符/含大量中文的说明行 */
function cleanCommandBlock(code: string): string {
  const out: string[] = []
  for (const raw of code.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('#')) continue
    const bare = line.replace(/^[#$]\s*/, '').trim()
    if (!bare) continue
    const cn = bare.match(/[\u4e00-\u9fa5]/g)?.length ?? 0
    if (cn > 0 && cn / bare.length > 0.3) continue
    out.push(bare)
  }
  return out.join('\n')
}

/** 从 AI 回复中提取可执行命令：优先取末尾的命令代码块（提示词约定推荐命令块放回答末尾），其次取第一个非中文句子 */
export function extractCommand(text: string): string {
  if (!text) return ''
  const re = /```(?:bash|sh|shell|console)?\s*\n([\s\S]*?)```/g
  let m: RegExpExecArray | null
  let lastCmd = ''
  while ((m = re.exec(text)) !== null) {
    const cmd = cleanCommandBlock(m[1])
    if (cmd) lastCmd = cmd
  }
  if (lastCmd) return lastCmd
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  for (const line of lines) {
    if (/^[#$]/.test(line)) return line.replace(/^[#$]\s*/, '')
    if (/[\u4e00-\u9fa5]/.test(line[0] ?? '')) continue
    if (/^[-*•\d.]/.test(line)) continue
    if (line.length > 2) return line
  }
  return ''
}

/** 把模型名转成更友好的展示名，如 deepseek-chat -> DeepSeek */
export function friendlyModelName(model: string): string {
  const m = model.toLowerCase()
  if (m.includes('deepseek')) return 'DeepSeek'
  if (m.includes('mimo')) return 'Mimo'
  if (m.includes('gpt')) return 'GPT'
  if (m.includes('qwen')) return 'Qwen'
  if (m.includes('glm')) return 'GLM'
  if (m.includes('claude')) return 'Claude'
  if (m.includes('ollama') || m.includes('llama')) return 'Ollama'
  const trimmed = model.trim()
  return trimmed || 'AI'
}

/** 把 ISO 时间字符串格式化为「年 月 日 时:分」，非法输入返回 '-' */
export function formatDateTime(iso: string): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  if (d.getFullYear() <= 1970) return '-'
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  const day = d.getDate()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${y}年${m}月${day}日 ${hh}:${mm}`
}

/** 把 ISO 时间格式化为相对时间（中文），用于卡片上的紧凑展示 */
export function formatRelativeTime(iso: string): string {
  if (!iso) return '-'
  const d = new Date(iso)
  const t = d.getTime()
  if (Number.isNaN(t) || d.getFullYear() <= 1970) return '-'
  const diff = Math.max(0, Date.now() - t)
  const sec = Math.floor(diff / 1000)
  if (sec < 60) return '刚刚'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} 分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小时前`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day} 天前`
  const month = Math.floor(day / 30)
  if (month < 12) return `${month} 个月前`
  return `${Math.floor(day / 365)} 年前`
}

/** 格式化为「YYYY-MM-DD HH:mm:ss」（本地时区），用于审计日志等需要精确时间的场景 */
export function formatDateTimeSeconds(iso: string): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  if (d.getFullYear() <= 1970) return '-'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** 把字节数格式化为可读大小，如 1.2 GB */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '-'
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n
  let i = -1
  do {
    v /= 1024
    i += 1
  } while (v >= 1024 && i < units.length - 1)
  return `${v.toFixed(1)} ${units[i]}`
}

/** 把字节/秒格式化为可读速率 */
export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s'
  if (bytesPerSec < 1024) return `${bytesPerSec.toFixed(0)} B/s`
  const units = ['KB/s', 'MB/s', 'GB/s']
  let v = bytesPerSec
  let i = -1
  do {
    v /= 1024
    i += 1
  } while (v >= 1024 && i < units.length - 1)
  return `${v.toFixed(1)} ${units[i]}`
}