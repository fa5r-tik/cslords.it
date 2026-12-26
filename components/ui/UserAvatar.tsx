'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

interface UserAvatarProps {
  src?: string | null
  name?: string | null
  fallbackText?: string
  className?: string
  fallbackClassName?: string
  alt?: string
}

/**
 * Renders a user's profile image (with initials fallback) and opens a
 * full-size lightbox preview when clicked.
 */
export function UserAvatar({
  src,
  name,
  fallbackText,
  className = 'w-8 h-8 rounded-full object-cover border border-[var(--blue-border)]/40',
  fallbackClassName = 'w-8 h-8 rounded-full bg-[var(--red-action)]/30 border border-[var(--blue-border)]/40 flex items-center justify-center font-bold text-xs text-white',
  alt,
}: UserAvatarProps) {
  const [previewOpen, setPreviewOpen] = useState(false)

  useEffect(() => {
    if (!previewOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewOpen])

  const displayLabel = name?.trim() || alt || 'User'
  const letter = (fallbackText || displayLabel).charAt(0).toUpperCase() || 'U'

  if (!src) {
    return <div className={fallbackClassName}>{letter}</div>
  }

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setPreviewOpen(true)
        }}
        title={`View ${displayLabel}'s photo`}
        aria-label={`View ${displayLabel}'s photo`}
        className="shrink-0 rounded-full p-0 border-0 bg-transparent cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue-glow)] transition-transform hover:scale-105"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt || displayLabel} className={className} />
      </button>

      {previewOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${displayLabel} photo preview`}
            onClick={() => setPreviewOpen(false)}
            className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-md w-full rounded-2xl bg-[#0b1023] border border-[var(--blue-border)]/50 shadow-[0_0_40px_rgba(30,110,255,0.35)] overflow-hidden"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
                <p className="text-sm font-bold text-white truncate pr-2">{displayLabel}</p>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  aria-label="Close photo preview"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 flex items-center justify-center bg-black/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={alt || displayLabel}
                  className="max-h-[70dvh] w-auto max-w-full rounded-xl object-contain"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
