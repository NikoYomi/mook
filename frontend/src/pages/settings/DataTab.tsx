import { useRef, useState } from 'react'
import { api, type BackupData } from '../../api/client'
import { useAi } from '../../store/ai'
import { useCommands } from '../../store/commands'
import { useServers } from '../../store/servers'
import { MIN_PASSWORD_LEN, isBackupPasswordMissing } from '../../utils/password'
import { isDragSelectingInside } from '../../utils/selection'
import { DatabaseIcon, DownloadIcon, LoaderIcon, UploadIcon } from '../../components/icons'
import { SettingsCard, SettingsHeader } from './ui'

interface Props {
  showToast: (msg: string, type?: 'ok' | 'err') => void
}

export default function DataTab({ showToast }: Props) {
  const importRef = useRef<HTMLInputElement>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [pwdModal, setPwdModal] = useState<'export' | 'import' | null>(null)
  const [pwd, setPwd] = useState('')
  const [pwdConfirm, setPwdConfirm] = useState('')
  const [pwdBusy, setPwdBusy] = useState(false)
  const pwdModalRef = useRef<HTMLDivElement>(null)
  const [pendingImportData, setPendingImportData] = useState<string | null>(null)

  const replaceCommands = useCommands((s) => s.replace)
  const initCommands = useCommands((s) => s.init)
  const loadServers = useServers((s) => s.load)
  const refreshAi = useAi((s) => s.refresh)

  async function handleExport() {
    setPwd('')
    setPwdConfirm('')
    setPwdModal('export')
  }

  async function confirmExport() {
    if (pwd.length < MIN_PASSWORD_LEN) {
      showToast(`备份密码至少 ${MIN_PASSWORD_LEN} 位`, 'err')
      return
    }
    if (pwd !== pwdConfirm) {
      showToast('两次输入的密码不一致', 'err')
      return
    }
    setPwdBusy(true)
    try {
      const res = await api.exportBackup(pwd)
      const blob = new Blob([JSON.stringify(res)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      const d = new Date()
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
      a.href = url
      a.download = `mook-backup-${stamp}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setPwdModal(null)
      showToast('备份已导出（已用密码加密，请妥善保管密码）')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败', 'err')
    } finally {
      setPwdBusy(false)
    }
  }

  async function handleImportFile(file: File | undefined) {
    if (!file) return
    setBackupBusy(true)
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as BackupData | { data: string }
      if (parsed && typeof (parsed as { data?: string }).data === 'string' && (parsed as { data: string }).data) {
        setPendingImportData((parsed as { data: string }).data)
        setPwd('')
        setPwdModal('import')
        return
      }
      const data = parsed as BackupData
      if (!data || data.version !== 1 || !Array.isArray(data.servers)) {
        throw new Error('不是有效的 Mook 备份文件')
      }
      await restoreLegacy(data)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入失败', 'err')
    } finally {
      setBackupBusy(false)
      if (importRef.current) importRef.current.value = ''
    }
  }

  async function confirmImport() {
    if (!pendingImportData) return
    // 还原只用「非空」校验：旧备份口令可能短于当前下限
    if (isBackupPasswordMissing(pwd)) {
      showToast('请输入备份密码', 'err')
      return
    }
    setPwdBusy(true)
    try {
      const res = await api.restoreBackup({ password: pwd, data: pendingImportData })
      await Promise.all([loadServers(), refreshAi(), initCommands()])
      setPwdModal(null)
      setPendingImportData(null)
      showToast(`还原成功：${res.servers_restored} 台服务器、AI 设置与常用命令已恢复`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '还原失败', 'err')
    } finally {
      setPwdBusy(false)
      if (importRef.current) importRef.current.value = ''
    }
  }

  async function restoreLegacy(data: BackupData) {
    const res = await api.restoreBackup({
      version: data.version,
      servers: data.servers,
      settings: data.settings ?? {},
    })
    if (Array.isArray(data.common_commands)) {
      const raw = data.common_commands as unknown as Array<Record<string, unknown>>
      const cmds = raw
        .filter((x) => x && typeof x.name === 'string' && typeof x.command === 'string')
        .map((x, i) => ({
          id:
            typeof x.id === 'string' && x.id
              ? (x.id as string)
              : `imp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`,
          name: x.name as string,
          command: x.command as string,
          category: typeof x.category === 'string' ? (x.category as string) : undefined,
          createdAt: typeof x.createdAt === 'number' ? (x.createdAt as number) : Date.now(),
          scope: x.scope === 'hosts' ? ('hosts' as const) : ('all' as const),
          serverIds: Array.isArray(x.server_ids) ? (x.server_ids as number[]) : [],
        }))
      replaceCommands(cmds)
    }
    await Promise.all([loadServers(), refreshAi(), initCommands()])
    const cmdCount = Array.isArray(data.common_commands) ? data.common_commands.length : 0
    showToast(
      `还原成功：${res.servers_restored} 台服务器、AI 设置${cmdCount > 0 ? `、${cmdCount} 条常用命令` : ''}已恢复`,
    )
  }

  return (
    <div className="space-y-5">
      <SettingsHeader
        title="数据管理"
        description="备份与还原服务器、AI 设置与常用命令"
        icon={<DatabaseIcon size={17} />}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <section className="flex flex-col rounded-2xl border border-line bg-panel-2/50 p-4 sm:p-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-dim text-accent ring-1 ring-accent/15">
            <UploadIcon size={18} />
          </span>
          <h3 className="mt-3 text-[14px] font-semibold text-ink">导出数据</h3>
          <p className="mt-1 flex-1 text-[12px] leading-relaxed text-soft">
            使用备份密码加密导出，包含服务器配置、AI 设置与常用命令
          </p>
          <button
            onClick={handleExport}
            disabled={backupBusy}
            className="btn-primary mt-4 self-start"
            title="导出数据备份文件（密码加密，服务器、AI 设置与常用命令）"
          >
            {backupBusy ? (
              <>
                <LoaderIcon size={15} className="animate-spin" /> 处理中…
              </>
            ) : (
              <>
                <UploadIcon size={15} /> 导出数据
              </>
            )}
          </button>
        </section>

        <section className="flex flex-col rounded-2xl border border-line bg-panel-2/50 p-4 sm:p-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-panel text-soft">
            <DownloadIcon size={18} />
          </span>
          <h3 className="mt-3 text-[14px] font-semibold text-ink">导入数据</h3>
          <p className="mt-1 flex-1 text-[12px] leading-relaxed text-soft">
            从备份文件还原；导入会覆盖当前全部服务器与 AI 设置（常用命令也会被替换）
          </p>
          <button
            onClick={() => importRef.current?.click()}
            disabled={backupBusy}
            className="btn-ghost mt-4 self-start"
            title="从备份文件导入数据"
          >
            <DownloadIcon size={15} /> 导入数据
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => handleImportFile(e.target.files?.[0])}
          />
        </section>
      </div>

      <SettingsCard title="包含内容" icon={<DatabaseIcon size={14} />}>
        <ul className="space-y-1.5 text-[13px] text-soft">
          <li>· 常用命令</li>
          <li>· 服务器配置（含凭据密文）</li>
          <li>· AI 相关设置（各厂商密钥独立保存）</li>
        </ul>
        <p className="mt-3 border-t border-line/70 pt-3 text-[12px] leading-relaxed text-faint">
          导出会使用你设置的<strong className="text-soft">备份密码</strong>对整份文件加密，导入时需输入同一密码还原。
          请妥善保管备份密码，忘记密码将无法解密。
        </p>
      </SettingsCard>

      {/* 备份密码弹窗 */}
      {pwdModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
          onClick={(e) => {
            if (e.target !== e.currentTarget || pwdBusy) return
            if (isDragSelectingInside(pwdModalRef.current)) return
            setPwdModal(null)
          }}
          role="dialog"
          aria-modal="true"
          aria-label={pwdModal === 'export' ? '设置备份密码' : '输入备份密码'}
        >
          <div
            ref={pwdModalRef}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl shadow-black/60"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-line px-4 py-3.5 sm:px-5 sm:py-4">
              <h3 className="text-[15px] font-semibold text-ink">
                {pwdModal === 'export' ? '设置备份密码' : '输入备份密码'}
              </h3>
              <p className="mt-0.5 text-xs text-soft">
                {pwdModal === 'export'
                  ? '导出文件将使用该密码加密，请妥善保管'
                  : '该备份文件已加密，请输入导出时设置的密码'}
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (pwdModal === 'export') confirmExport()
                else confirmImport()
              }}
              className="space-y-3 px-4 py-4 sm:px-5"
            >
              <label className="block">
                <span className="label">
                  {pwdModal === 'export' ? `备份密码（至少 ${MIN_PASSWORD_LEN} 位）` : '备份密码'}
                </span>
                <input
                  type="password"
                  value={pwd}
                  onChange={(e) => setPwd(e.target.value)}
                  className="input font-mono"
                  autoComplete="new-password"
                  autoFocus
                />
              </label>
              {pwdModal === 'export' && (
                <label className="block">
                  <span className="label">确认密码</span>
                  <input
                    type="password"
                    value={pwdConfirm}
                    onChange={(e) => setPwdConfirm(e.target.value)}
                    className="input font-mono"
                    autoComplete="new-password"
                  />
                </label>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setPwdModal(null)} disabled={pwdBusy} className="btn-ghost">
                  取消
                </button>
                <button type="submit" disabled={pwdBusy} className="btn-primary">
                  {pwdBusy ? (
                    <>
                      <LoaderIcon size={14} className="animate-spin" /> 处理中…
                    </>
                  ) : pwdModal === 'export' ? (
                    '导出并加密'
                  ) : (
                    '解密并还原'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
