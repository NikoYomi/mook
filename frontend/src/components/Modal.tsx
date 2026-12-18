import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { XIcon } from './icons'
import { isDragSelectingInside } from '../utils/selection'

interface Props {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  width?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'
  height?: string
  /** Overrides the scrollable body container classes (e.g. flush layout). */
  bodyClassName?: string
}

const WIDTHS = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-3xl', '2xl': 'max-w-4xl' }

export default function Modal({ open, title, description, onClose, children, width = 'md', height, bodyClassName }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // 无障碍：打开时聚焦首个可聚焦元素、Tab 焦点陷阱、Esc 关闭、关闭后还原焦点
  useEffect(() => {
    if (!open) return
    const prevActive = document.activeElement as HTMLElement | null
    const box = boxRef.current
    if (!box) return
    const focusables = () =>
      Array.from(
        box.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null)
    const isTopmost = () => {
      const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]')
      return dialogs.length === 0 || dialogs[dialogs.length - 1] === box
    }
    // 子元素自带 autoFocus（如输入框）时不抢焦点
    if (!box.contains(document.activeElement)) {
      const first = focusables()[0]
      ;(first ?? box).focus()
    }
    const onKey = (e: KeyboardEvent) => {
      // 仅最上层弹窗响应 Esc / 焦点陷阱（嵌套的自定义 portal 弹窗在后打开，DOM 顺序更靠后）
      if (!isTopmost()) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const els = focusables()
      if (els.length === 0) {
        e.preventDefault()
        return
      }
      const firstEl = els[0]
      const lastEl = els[els.length - 1]
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault()
        lastEl.focus()
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault()
        firstEl.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      prevActive?.focus?.()
    }
  }, [open])

  if (!open) return null

  // 修复：鼠标在输入框内框选/拖选文字把选择拖出弹窗边界，
  // mouseup 落在背景遮罩上会触发点击关闭，导致已输入内容丢失。
  // 当框内输入控件存在非空选区、或 DOM 选择非折叠且起点在弹窗内时，
  // 认为是"框选拖拽"，不触发关闭。
  function handleOutsideClick() {
    if (isDragSelectingInside(boxRef.current)) return
    onClose()
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={handleOutsideClick}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        ref={boxRef}
        tabIndex={-1}
        className={`flex w-full ${WIDTHS[width]} ${height ?? ''} max-h-[calc(100dvh-1.5rem)] flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl shadow-black/60 focus:outline-none sm:max-h-[90vh]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold tracking-tight text-ink">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-soft">{description}</p>}
          </div>
          <button
            onClick={onClose}
            className="icon-btn -mr-1.5 -mt-1 h-9 w-9 shrink-0 sm:h-8 sm:w-8"
            title="关闭"
            aria-label="关闭"
          >
            <XIcon size={16} />
          </button>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto ${bodyClassName ?? 'px-4 py-4 sm:px-6 sm:py-5'}`}>{children}</div>
      </div>
    </div>,
    document.body
  )
}