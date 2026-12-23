'use client'

import { useEffect, useState } from 'react'
import { Star } from 'lucide-react'

interface StoredSavedItem {
  id: string
  name: string
  type: string
  href?: string
  viewedAt?: string
}

interface ResourceTrackerProps {
  id: string
  kind: 'course' | 'folder'
  title: string
  href: string
}

export function ResourceTracker({ id, kind, title, href }: ResourceTrackerProps) {
  const [isFav, setIsFav] = useState(false)

  useEffect(() => {
    try {
      const rawRecent = JSON.parse(localStorage.getItem('cslords_recent') || '[]')
      const recentList: StoredSavedItem[] = Array.isArray(rawRecent) ? rawRecent : []
      const nextRecent: StoredSavedItem[] = [
        { id, name: title, type: kind, href, viewedAt: new Date().toISOString() },
        ...recentList.filter((item) => item.id !== id),
      ].slice(0, 15)
      localStorage.setItem('cslords_recent', JSON.stringify(nextRecent))

      const rawFav = JSON.parse(localStorage.getItem('cslords_favorites') || '[]')
      if (Array.isArray(rawFav)) {
        const matched = rawFav.some((item: StoredSavedItem) => item.id === id)
        Promise.resolve().then(() => setIsFav(matched))
      }
    } catch {
      // ignore localStorage errors
    }
  }, [id, kind, title, href])

  const toggleFavorite = () => {
    try {
      const rawFav = JSON.parse(localStorage.getItem('cslords_favorites') || '[]')
      const list: StoredSavedItem[] = Array.isArray(rawFav) ? rawFav : []
      const exists = list.some((item) => item.id === id)
      const next = exists
        ? list.filter((item) => item.id !== id)
        : [{ id, name: title, type: kind, href }, ...list]
      localStorage.setItem('cslords_favorites', JSON.stringify(next))
      setIsFav(!exists)
    } catch {
      // ignore localStorage errors
    }
  }

  return (
    <button
      type="button"
      onClick={toggleFavorite}
      aria-label={isFav ? 'Remove from saved' : 'Save to favorites'}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer shrink-0 ${
        isFav
          ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
          : 'border-slate-700/80 bg-slate-800/60 text-slate-300 hover:text-white hover:border-[var(--blue-border)]'
      }`}
    >
      <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-300' : ''}`} />
      <span>{isFav ? 'Saved' : 'Save'}</span>
    </button>
  )
}
