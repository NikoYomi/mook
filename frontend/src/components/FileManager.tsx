import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type FileEntry } from '../api/client'
import Modal from './Modal'
import {
  AlertIcon,
  DownloadIcon,
  FileIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  HomeIcon,
  LoaderIcon,
  PencilIcon,
  RefreshIcon,
  ServerIcon,
  TrashIcon,
  UploadIcon,
} from './icons'

function formatSize(n: number): string {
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

interface Crumb {
  name: string
  path: string
}

function crumbsOf(dir: string): Crumb[] {
  if (dir === '/') return [{ name: '/', path: '/' }]
  const parts = dir.split('/').filter(Boolean)
  const out: Crumb[] = [{ name: '/', path: '/' }]
  let acc = ''
  for (const p of parts) {
    acc += '/' + p
    out.push({ name: p, path: acc })
  }
  return out
}

export default function FileManager({ serverId }: { serverId: number | null }) {
  const [dir, setDir] = useState('/')
  const [entries, setEntries] = useState<FileEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [mkdirOpen, setMkdirOpen] = useState(false)
  const [renaming, setRenaming] = useState<FileEntry | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(
    async (d: string) => {
      if (serverId == null) return
      setLoading(true)
      setError('')
      try {
        const res = await api.listFiles(serverId, d)
        setEntries(res.entries)
        setDir(res.path)
      } catch (err) {
        setError(err instanceof Error ? err.message : '读取目录失败')
      } finally {
        setLoading(false)
      }
    },
    [serverId],
  )

  useEffect(() => {
    if (serverId != null) load('/')
    else {
      setEntries([])
      setDir('/')
    }
  }, [serverId, load])

  if (serverId == null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2.5 p-4 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-panel-2 text-faint">
          <ServerIcon size={18} />
        </span>
        <p className="max-w-[13rem] text-xs leading-relaxed text-faint">
          打开一个终端后，可在此上传 / 下载 / 管理服务器文件
        </p>
      </div>
    )
  }

  const sid = serverId
  const parentDir = dir === '/' ? '/' : dir.slice(0, dir.lastIndexOf('/')) || '/'
  const folders = entries.filter((e) => e.is_dir)
  const files = entries.filter((e) => !e.is_dir)
  const crumbs = crumbsOf(dir)

  function enter(e: FileEntry) {
    if (e.is_dir) load(e.path)
  }

  function download(e: FileEntry) {
    const a = document.createElement('a')
    a.href = api.downloadUrl(sid, e.path)
    a.download = e.name
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  async function remove(e: FileEntry) {
    const tip = e.is_dir
      ? `确定删除目录「${e.name}」吗？目录及其内容将被递归删除！`
      : `确定删除文件「${e.name}」吗？`
    if (!window.confirm(tip)) return
    try {
      await api.remove(sid, e.path)
      await load(dir)
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
    }
  }

  async function onPickFile(f: File | undefined) {
    if (!f) return
    setUploading(true)
    setError('')
    try {
      await api.uploadFile(sid, dir, f)
      await load(dir)
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传失败')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* 工具栏 */}
      <div className="flex items-center gap-1 border-b border-line px-2.5 py-2">
        <button
          className="icon-btn h-7 w-7"
          onClick={() => load('/')}
          title="根目录"
          aria-label="根目录"
        >
          <HomeIcon size={14} />
        </button>
        <button
          className="icon-btn h-7 w-7"
          onClick={() => load(parentDir)}
          disabled={dir === '/'}
          title="上一级"
          aria-label="上一级"
        >
          <FolderOpenIcon size={14} className="rotate-180" />
        </button>
        <button
          className="icon-btn h-7 w-7"
          onClick={() => load(dir)}
          title="刷新"
          aria-label="刷新"
        >
          <RefreshIcon size={14} />
        </button>
        <div className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />
        <button
          className="icon-btn h-7 w-7"
          onClick={() => setMkdirOpen(true)}
          title="新建目录"
          aria-label="新建目录"
        >
          <FolderPlusIcon size={14} />
        </button>
        <button
          className="icon-btn h-7 w-7"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="上传文件"
          aria-label="上传文件"
        >
          {uploading ? <LoaderIcon size={14} className="animate-spin" /> : <UploadIcon size={14} />}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => onPickFile(e.target.files?.[0])}
        />
      </div>

      {/* 面包屑路径 */}
      <div className="flex items-center gap-0.5 overflow-x-auto border-b border-line px-2.5 py-1.5 text-[11px]">
        {crumbs.map((c, i) => (
          <span key={c.path} className="flex shrink-0 items-center gap-0.5">
            {i > 0 && <span className="text-faint/60">/</span>}
            <button
              onClick={() => load(c.path)}
              className={`max-w-[9rem] cursor-pointer truncate rounded px-1 py-0.5 font-mono transition-colors duration-150 hover:bg-panel-2 ${
                i === crumbs.length - 1 ? 'text-ink' : 'text-faint hover:text-soft'
              }`}
              title={c.path}
            >
              {c.name}
            </button>
          </span>
        ))}
      </div>

      {error && (
        <div className="flex items-start gap-1.5 border-b border-danger/20 bg-danger-dim px-3 py-1.5 text-[11px] text-danger">
          <AlertIcon size={12} className="mt-0.5 shrink-0 text-danger" />
          <span className="min-w-0 flex-1 break-all">{error}</span>
          <button
            type="button"
            onClick={() => load(dir)}
            disabled={loading}
            className="shrink-0 cursor-pointer rounded px-1.5 py-0.5 font-medium underline-offset-2 transition-colors duration-150 hover:bg-danger/10 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            title="重新加载当前目录"
          >
            重试
          </button>
        </div>
      )}

      {/* 列表 */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-xs text-faint">
            <LoaderIcon size={14} className="animate-spin text-accent" />
            读取中…
          </div>
        ) : entries.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-panel-2 text-faint">
              <FolderOpenIcon size={18} />
            </span>
            <p className="text-xs text-faint">目录为空</p>
          </div>
        ) : (
          <div className="space-y-0.5 p-1.5">
            {[...folders, ...files].map((e) => (
              <div
                key={e.path}
                className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors duration-150 hover:bg-raise ${
                  e.is_dir ? 'cursor-pointer' : ''
                }`}
                onClick={() => e.is_dir && enter(e)}
                onDoubleClick={() => !e.is_dir && download(e)}
              >
                {e.is_dir ? (
                  <FolderOpenIcon size={15} className="shrink-0 text-info" />
                ) : (
                  <FileIcon size={15} className="shrink-0 text-faint" />
                )}
                <span className="min-w-0 flex-1 truncate text-xs text-soft" title={e.name}>
                  {e.name}
                </span>
                {!e.is_dir && (
                  <span className="hidden shrink-0 font-mono text-[11px] text-faint sm:inline">
                    {formatSize(e.size)}
                  </span>
                )}
                <span className="hidden shrink-0 font-mono text-[11px] text-faint md:inline">
                  {e.mod_time}
                </span>
                <div className="flex shrink-0 items-center gap-0.5 sm:opacity-0 sm:transition-opacity sm:duration-150 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                  <button
                    className="icon-btn h-6 w-6"
                    title="重命名"
                    aria-label={`重命名 ${e.name}`}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      setRenaming(e)
                    }}
                  >
                    <PencilIcon size={12} />
                  </button>
                  {!e.is_dir && (
                    <button
                      className="icon-btn h-6 w-6 hover:text-accent"
                      title="下载"
                      aria-label={`下载 ${e.name}`}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        download(e)
                      }}
                    >
                      <DownloadIcon size={13} />
                    </button>
                  )}
                  <button
                    className="icon-btn h-6 w-6 hover:text-danger"
                    title="删除"
                    aria-label={`删除 ${e.name}`}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      remove(e)
                    }}
                  >
                    <TrashIcon size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <NameModal
        open={mkdirOpen}
        title="新建目录"
        description={`当前目录：${dir}`}
        placeholder="目录名称"
        confirmText="创建"
        onClose={() => setMkdirOpen(false)}
        onSubmit={async (name) => {
          await api.mkdir(sid, dir === '/' ? `/${name}` : `${dir}/${name}`)
          await load(dir)
          setMkdirOpen(false)
        }}
      />

      <NameModal
        open={renaming != null}
        title="重命名"
        description={renaming ? `当前路径：${renaming.path}` : ''}
        placeholder="新名称"
        confirmText="保存"
        initialValue={renaming?.name ?? ''}
        onClose={() => setRenaming(null)}
        onSubmit={async (name) => {
          if (!renaming) return
          if (name === renaming.name) {
            setRenaming(null)
            return
          }
          const parent = renaming.path.slice(0, renaming.path.lastIndexOf('/')) || ''
          await api.rename(sid, renaming.path, `${parent}/${name}`)
          await load(dir)
          setRenaming(null)
        }}
      />
    </div>
  )
}

function NameModal({
  open,
  title,
  description,
  placeholder,
  confirmText,
  initialValue = '',
  onClose,
  onSubmit,
}: {
  open: boolean
  title: string
  description?: string
  placeholder: string
  confirmText: string
  initialValue?: string
  onClose: () => void
  onSubmit: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(initialValue)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setName(initialValue)
      setError('')
      setBusy(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function submit() {
    const n = name.trim()
    if (!n) {
      setError('请输入名称')
      return
    }
    if (n.includes('/')) {
      setError('名称不能包含 /')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSubmit(n)
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} title={title} description={description} onClose={onClose}>
      <div className="space-y-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submit()
            }
          }}
          className="input font-mono"
          placeholder={placeholder}
          autoFocus
        />
        {error && (
          <div className="rounded-lg border border-danger/25 bg-danger-dim px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose} title="取消">
            取消
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy} title={confirmText}>
            {busy ? '处理中…' : confirmText}
          </button>
        </div>
      </div>
    </Modal>
  )
}
