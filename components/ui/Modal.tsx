'use client'

import React, { useEffect, useId, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  footer?: React.ReactNode
  maxWidth?: string
}

const openModalStack: symbol[] = []

function subscribeEmpty() {
  return () => {}
}

function useIsClient() {
  return useSyncExternalStore(subscribeEmpty, () => true, () => false)
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'textarea:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',')

  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
  )
}

export function Modal({
  isOpen,
  onClose,
  title,
  children,
  footer,
  maxWidth = 'max-w-lg',
}: ModalProps) {
  const isClient = useIsClient()
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!isOpen || !isClient) return

    const modalToken = Symbol('modal')
    openModalStack.push(modalToken)

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const previousFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    const focusTimer = window.setTimeout(() => {
      const panel = panelRef.current
      if (!panel) return
      const focusable = getFocusableElements(panel)
      if (focusable.length > 0) {
        focusable[0].focus({ preventScroll: true })
      } else {
        panel.focus({ preventScroll: true })
      }
    }, 0)

    const handleKeyDown = (e: KeyboardEvent) => {
      if (openModalStack[openModalStack.length - 1] !== modalToken) return

      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }

      if (e.key === 'Tab') {
        const panel = panelRef.current
        if (!panel) return
        const focusable = getFocusableElements(panel)
        if (focusable.length === 0) {
          e.preventDefault()
          panel.focus({ preventScroll: true })
          return
        }

        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        const active = document.activeElement

        if (!panel.contains(active)) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus({ preventScroll: true })
        } else if (e.shiftKey && active === first) {
          e.preventDefault()
          last.focus({ preventScroll: true })
        } else if (!e.shiftKey && active === last) {
          e.preventDefault()
          first.focus({ preventScroll: true })
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKeyDown)
      const idx = openModalStack.lastIndexOf(modalToken)
      if (idx !== -1) openModalStack.splice(idx, 1)
      if (openModalStack.length === 0) {
        document.body.style.overflow = previousOverflow
      }
      if (previousFocused && document.contains(previousFocused)) {
        previousFocused.focus({ preventScroll: true })
      }
    }
  }, [isOpen, isClient])

  if (!isOpen || !isClient) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCloseRef.current()
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative bg-[var(--bg-secondary)]/95 backdrop-blur-xl border border-[var(--blue-border)] rounded-xl w-full ${maxWidth} max-h-[calc(100dvh-2rem)] shadow-[0_0_35px_rgba(46,111,217,0.35)] overflow-hidden flex flex-col focus:outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-700/60 bg-[var(--bg-primary)]/70">
          <h3 id={titleId} className="text-base sm:text-lg font-bold text-white tracking-wide truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body (Only this region scrolls) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6">
          {children}
        </div>

        {/* Fixed Footer */}
        {footer && (
          <div className="shrink-0 flex flex-wrap items-center justify-end gap-3 px-5 sm:px-6 py-4 border-t border-slate-700/60 bg-[var(--bg-primary)]/70">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
