'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { Search, X } from 'lucide-react'

type SearchKind = 'all' | 'course' | 'folder' | 'file' | 'year'

interface SearchResult {
  kind: 'year' | 'course' | 'folder' | 'file'
  title: string
  subtitle: string
  href: string
  external?: boolean
}

const KIND_ICON: Record<SearchResult['kind'], string> = {
  year: '🎓',
  course: '📘',
  folder: '📁',
  file: '📄',
}

function subscribeEmpty() {
  return () => {}
}

export function GlobalSearch() {
  const isClient = useSyncExternalStore(subscribeEmpty, () => true, () => false)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<SearchKind>('all')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((prev) => !prev)
      } else if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => {
      window.clearTimeout(timer)
      document.body.style.overflow = previousOverflow
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const trimmed = q.trim()
    if (trimmed.length < 2) {
      Promise.resolve().then(() => setResults([]))
      return
    }

    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&kind=${encodeURIComponent(kind)}`,
          { cache: 'no-store' }
        )
        if (res.ok) {
          const data = (await res.json()) as { results?: SearchResult[] }
          setResults(data.results || [])
        }
      } catch {
        // non-fatal search fetch failure
      } finally {
        setLoading(false)
      }
    }, 250)

    return () => clearTimeout(timer)
  }, [q, kind, open])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Global Search (Ctrl+K)"
        title="Search (Ctrl+K)"
        className="flex items-center justify-center gap-2 rounded-lg border border-[var(--blue-border)]/40 bg-[var(--bg-secondary)]/70 p-2 xl:px-2.5 xl:py-1.5 text-xs text-slate-300 hover:text-white hover:border-[var(--blue-border)] transition cursor-pointer shrink-0"
      >
        <Search className="w-4 h-4 text-[var(--blue-glow)] shrink-0" />
        <span className="hidden xl:inline whitespace-nowrap">Search...</span>
        <kbd className="hidden 2xl:inline rounded bg-[var(--bg-primary)]/80 px-1.5 py-0.5 text-[10px] text-slate-400 border border-slate-700/80 whitespace-nowrap">
          Ctrl+K
        </kbd>
      </button>

      {open &&
        isClient &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-start justify-center bg-black/80 p-4 pt-12 sm:pt-20 backdrop-blur-sm animate-fadeIn"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Global Search"
              className="w-full max-w-lg max-h-[calc(100dvh-4rem)] flex flex-col rounded-2xl border border-[var(--blue-border)]/60 bg-[var(--bg-secondary)]/95 shadow-[0_0_30px_rgba(30,110,255,0.28)] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="shrink-0 p-4 pb-3 border-b border-slate-700/70 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <Search className="w-4 h-4 text-[var(--blue-glow)] shrink-0" />
                  <input
                    ref={inputRef}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Search courses, folders, files, or years..."
                    className="flex-1 min-w-0 bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close Search"
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      ['all', 'All'],
                      ['course', 'Courses'],
                      ['folder', 'Folders'],
                      ['file', 'Files'],
                      ['year', 'Years'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKind(k)}
                      className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                        kind === k
                          ? 'bg-[var(--blue-glow)] text-white'
                          : 'bg-slate-800/70 text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-3">
                {loading && (
                  <p className="py-6 text-center text-xs text-slate-400">Searching...</p>
                )}
                {!loading && q.trim().length >= 2 && results.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-400">No results found.</p>
                )}
                {!loading && q.trim().length < 2 && (
                  <p className="py-6 text-center text-xs text-slate-500">
                    Type at least 2 characters to search (Arabic or English).
                  </p>
                )}
                <ul className="flex flex-col gap-1">
                  {results.map((r, idx) =>
                    r.external ? (
                      <li key={`${r.kind}-${idx}`}>
                        <a
                          href={r.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setOpen(false)}
                          className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-slate-800/70 transition"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span className="shrink-0">{KIND_ICON[r.kind]}</span>
                            <span className="truncate font-medium text-white" dir="ltr">
                              {r.title}
                            </span>
                          </span>
                          <span className="shrink-0 text-[11px] text-slate-400">{r.subtitle}</span>
                        </a>
                      </li>
                    ) : (
                      <li key={`${r.kind}-${idx}`}>
                        <Link
                          href={r.href}
                          onClick={() => setOpen(false)}
                          className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-slate-800/70 transition"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span className="shrink-0">{KIND_ICON[r.kind]}</span>
                            <span className="truncate font-medium text-white">{r.title}</span>
                          </span>
                          <span className="shrink-0 text-[11px] text-slate-400">{r.subtitle}</span>
                        </Link>
                      </li>
                    )
                  )}
                </ul>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
