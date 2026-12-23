'use client'

import { useEffect, useState } from 'react'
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

export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<SearchKind>('all')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)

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
        aria-label="Global Search"
        className="flex items-center gap-2 rounded-lg border border-[var(--blue-border)]/40 bg-[var(--bg-secondary)]/70 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white hover:border-[var(--blue-border)] transition cursor-pointer"
      >
        <Search className="w-3.5 h-3.5 text-[var(--blue-glow)] shrink-0" />
        <span className="hidden lg:inline">Search...</span>
        <kbd className="hidden xl:inline rounded bg-[var(--bg-primary)]/80 px-1.5 py-0.5 text-[10px] text-slate-400 border border-slate-700/80">
          Ctrl+K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 p-4 pt-20 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[var(--blue-border)]/60 bg-[var(--bg-secondary)] p-4 shadow-[0_0_30px_rgba(30,110,255,0.25)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-slate-700/70 pb-3">
              <Search className="w-4 h-4 text-[var(--blue-glow)] shrink-0" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search courses, folders, files, or years..."
                className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Search"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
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

            <div className="mt-3 max-h-80 overflow-y-auto pr-1">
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
                          <span>{KIND_ICON[r.kind]}</span>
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
                          <span>{KIND_ICON[r.kind]}</span>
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
        </div>
      )}
    </>
  )
}
