import type { ReactNode } from 'react'

/** 设置弹窗内每个子页顶部的标题区（标题 + 说明 + 图标） */
export function SettingsHeader({
  title,
  description,
  icon,
}: {
  title: string
  description?: string
  icon?: ReactNode
}) {
  return (
    <div className="mb-4 flex items-start gap-2.5">
      {icon && (
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-dim text-accent ring-1 ring-accent/15">
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <h2 className="font-display text-base font-semibold leading-tight tracking-tight text-ink">
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-[11px] leading-relaxed text-soft">{description}</p>
        )}
      </div>
    </div>
  )
}

/** 设置弹窗内的统一卡片容器（可带标题栏） */
export function SettingsCard({
  title,
  description,
  icon,
  children,
  className = '',
}: {
  title?: string
  description?: string
  icon?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`overflow-hidden rounded-xl border border-line bg-panel-2/50 ${className}`}>
      {title && (
        <div className="flex items-start gap-2 border-b border-line/70 px-4 py-3">
          {icon && <span className="mt-0.5 shrink-0 text-accent">{icon}</span>}
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
            {description && (
              <p className="mt-0.5 text-[11px] leading-relaxed text-soft">{description}</p>
            )}
          </div>
        </div>
      )}
      <div className="px-4 py-3.5">{children}</div>
    </section>
  )
}
