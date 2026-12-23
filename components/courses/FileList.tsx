'use client'

import { useEffect, useMemo, useState } from 'react'
import { MATERIAL_FILE_ICONS, type MaterialFileType } from '@/lib/courses/links'
import { Download, ExternalLink, Search, Star, X } from 'lucide-react'

export interface CourseResourceFile {
  id: string
  name: string
  url: string
  download_url?: string | null
  file_type: string
  description?: string | null
  created_at?: string
}

interface StoredSavedItem {
  id: string
  name: string
  type: string
  href?: string
  viewedAt?: string
}

export function FileList({ files }: { files: CourseResourceFile[] }) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'default' | 'name' | 'date'>('default')
  const [favIds, setFavIds] = useState<string[]>([])

  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('cslords_favorites') || '[]')
      if (Array.isArray(parsed)) {
        const ids = parsed.map((x: StoredSavedItem) => x.id).filter(Boolean)
        Promise.resolve().then(() => setFavIds(ids))
      }
    } catch {
      // ignore localStorage read errors
    }
  }, [])

  const toggleFavorite = (file: CourseResourceFile) => {
    try {
      const raw = JSON.parse(localStorage.getItem('cslords_favorites') || '[]')
      const list: StoredSavedItem[] = Array.isArray(raw) ? raw : []
      const exists = list.some((x) => x.id === file.id)
      const next: StoredSavedItem[] = exists
        ? list.filter((x) => x.id !== file.id)
        : [
            {
              id: file.id,
              name: file.name,
              type: file.file_type || 'other',
              href: `/api/go/${file.id}`,
            },
            ...list,
          ]
      localStorage.setItem('cslords_favorites', JSON.stringify(next))
      setFavIds(next.map((x) => x.id))
    } catch {
      // ignore localStorage write errors
    }
  }

  const recordRecent = (file: CourseResourceFile) => {
    try {
      const raw = JSON.parse(localStorage.getItem('cslords_recent') || '[]')
      const list: StoredSavedItem[] = Array.isArray(raw) ? raw : []
      const next: StoredSavedItem[] = [
        {
          id: file.id,
          name: file.name,
          type: file.file_type || 'other',
          href: `/api/go/${file.id}`,
          viewedAt: new Date().toISOString(),
        },
        ...list.filter((x) => x.id !== file.id),
      ].slice(0, 15)
      localStorage.setItem('cslords_recent', JSON.stringify(next))
    } catch {
      // ignore localStorage write errors
    }
  }

  const sortedFiles = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = files.filter(
      (f) =>
        !q ||
        f.name.toLowerCase().includes(q) ||
        (f.description || '').toLowerCase().includes(q)
    )

    if (sort === 'name') {
      return [...filtered].sort((a, b) => a.name.localeCompare(b.name))
    }
    if (sort === 'date') {
      return [...filtered].sort(
        (a, b) =>
          new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      )
    }
    return filtered
  }, [files, query, sort])

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files by name or description..."
            aria-label="Search files"
            className="w-full bg-[var(--bg-primary)]/50 border border-[var(--blue-border)]/40 rounded-lg pl-10 pr-9 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[var(--blue-border)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear file search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as 'default' | 'name' | 'date')}
          aria-label="Sort files"
          className="bg-[var(--bg-primary)]/60 border border-[var(--blue-border)]/40 rounded-lg px-3 py-2.5 text-xs font-semibold text-white focus:outline-none focus:border-[var(--blue-border)]"
        >
          <option value="default">Default Order</option>
          <option value="name">Name (A-Z)</option>
          <option value="date">Newest First</option>
        </select>
      </div>

      {sortedFiles.length === 0 ? (
        <div className="lms-card p-10 text-center text-xs text-slate-400">
          {files.length === 0
            ? 'No materials have been uploaded to this folder yet.'
            : 'No files match your search query.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {sortedFiles.map((file) => {
            const isFav = favIds.includes(file.id)
            const icon =
              MATERIAL_FILE_ICONS[file.file_type as MaterialFileType] ||
              MATERIAL_FILE_ICONS.other

            return (
              <div
                key={file.id}
                className="lms-card px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[var(--blue-border)]/70 transition"
              >
                <a
                  href={`/api/go/${file.id}?mode=view`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => recordRecent(file)}
                  className="flex items-center gap-3 min-w-0 flex-1 group"
                >
                  <span className="w-10 h-10 rounded-lg bg-[var(--bg-primary)] border border-slate-700/70 flex items-center justify-center text-xl shrink-0">
                    {icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className="text-sm font-semibold text-white group-hover:text-[var(--blue-glow)] truncate transition"
                      dir="ltr"
                    >
                      {file.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                      <span className="uppercase font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {file.file_type || 'file'}
                      </span>
                      {file.created_at && (
                        <span>{new Date(file.created_at).toLocaleDateString()}</span>
                      )}
                      {file.description && (
                        <>
                          <span>•</span>
                          <span className="truncate">{file.description}</span>
                        </>
                      )}
                    </div>
                  </div>
                </a>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => toggleFavorite(file)}
                    aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                    title={isFav ? 'Remove from favorites' : 'Save to favorites'}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      isFav
                        ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                        : 'border-slate-700 bg-slate-800/60 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-300' : ''}`} />
                  </button>

                  <a
                    href={`/api/go/${file.id}?mode=view`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => recordRecent(file)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> View
                  </a>

                  <a
                    href={`/api/go/${file.id}?mode=download`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => recordRecent(file)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--blue-glow)] hover:brightness-110 px-3 py-1.5 text-xs font-semibold text-white transition"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </a>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
