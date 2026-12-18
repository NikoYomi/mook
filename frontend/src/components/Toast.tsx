import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertIcon, CheckCircleIcon } from './icons'

export type ToastType = 'ok' | 'err'
export interface ToastState {
  type: ToastType
  msg: string
}

/** 统一的 Toast 状态管理（2.2 秒自动消失） */
export function useToast(duration = 2200) {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const showToast = useCallback(
    (msg: string, type: ToastType = 'ok') => {
      setToast({ type, msg })
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setToast(null), duration)
    },
    [duration],
  )
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return { toast, showToast }
}

/** 统一的 Toast 展示组件（portal 到 body，aria-live） */
export function Toast({ toast }: { toast: ToastState | null }) {
  if (!toast) return null
  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-0 bottom-5 z-[90] flex justify-center px-4 sm:bottom-auto sm:top-16"
      role="status"
      aria-live="polite"
    >
      <div className={toast.type === 'ok' ? 'toast toast-ok' : 'toast toast-err'}>
        {toast.type === 'ok' ? (
          <CheckCircleIcon size={15} className="shrink-0 text-accent" />
        ) : (
          <AlertIcon size={15} className="shrink-0 text-danger" />
        )}
        <span className="min-w-0 break-words">{toast.msg}</span>
      </div>
    </div>,
    document.body,
  )
}

/** 骨架屏占位块 */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-panel-2 ${className}`} aria-hidden="true" />
}
