'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Bell, CheckCheck, Megaphone, MessageCircle, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { NotificationType } from '@/types/database.types'

interface NotificationItem {
  id: string
  message: string
  type: NotificationType | null
  read: boolean
  created_at: string
}

export function NotificationBell() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [liveToast, setLiveToast] = useState<NotificationItem | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null

    async function loadNotifications() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      setUserId(user.id)

      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10)

      if (data) {
        setNotifications(data as NotificationItem[])
      }

      // Supabase Realtime subscription
      channel = supabase
        .channel(`notifications_${user.id}_${Date.now()}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const incoming = payload.new as NotificationItem
            setNotifications((prev) => [incoming, ...prev])
            setLiveToast(incoming)
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
            toastTimerRef.current = setTimeout(() => {
              setLiveToast((curr) => (curr?.id === incoming.id ? null : curr))
            }, 6500)
          }
        )
        .subscribe()
    }

    loadNotifications()

    return () => {
      if (channel) {
        supabase.removeChannel(channel)
      }
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current)
      }
    }
  }, [supabase])

  // Handle click outside to close dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const unreadCount = notifications.filter((n) => !n.read).length

  const markAllAsRead = async () => {
    if (!userId) return
    await supabase
      .from('notifications')
      .update({ read: true })
      .eq('user_id', userId)

    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
  }

  const markSingleAsRead = async (n: NotificationItem) => {
    if (!n.read) {
      await supabase.from('notifications').update({ read: true }).eq('id', n.id)
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
      )
    }
    setIsOpen(false)
    if (n.type === 'discussion') {
      router.push('/chat')
    } else if (n.type === 'course') {
      router.push('/home')
    }
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 rounded-full text-slate-300 hover:text-white hover:bg-[var(--bg-secondary)] border border-transparent hover:border-[var(--blue-border)] transition-all duration-200 focus:outline-none cursor-pointer"
        aria-label="Notifications"
      >
        <Bell className="w-5 h-5 text-[var(--blue-icon)]" />
        {unreadCount > 0 && (
          <span className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--red-action)] text-[10px] font-bold text-white shadow-[0_0_8px_var(--red-glow)] animate-pulse">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="fixed left-2 right-2 top-[4.25rem] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 max-h-[calc(100dvh-5.5rem)] flex flex-col rounded-xl bg-[var(--bg-secondary)] border border-[var(--blue-border)] shadow-[0_0_25px_rgba(46,111,217,0.25)] z-50 overflow-hidden animate-fadeIn">
          <div className="shrink-0 flex items-center justify-between p-4 border-b border-slate-700/60 bg-[var(--bg-primary)]/70">
            <h4 className="font-semibold text-white text-sm flex items-center gap-2">
              <Bell className="w-4 h-4 text-[var(--blue-glow)]" /> Notifications
            </h4>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="text-xs text-[var(--blue-glow)] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/80">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => markSingleAsRead(n)}
                  className={`p-3.5 text-xs transition cursor-pointer flex items-start gap-3 ${
                    n.read
                      ? 'opacity-70 bg-transparent hover:bg-[var(--bg-primary)]/40'
                      : 'bg-[var(--bg-primary)]/80 hover:bg-[var(--bg-primary)] border-l-2 border-[var(--red-action)]'
                  }`}
                >
                  <div className="flex-1">
                    <p className="text-white font-medium leading-relaxed">{n.message}</p>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </div>
                  {!n.read && (
                    <span className="w-2 h-2 rounded-full bg-[var(--red-action)] mt-1 shrink-0" />
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Real-time Live Notification Toast */}
      {liveToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-96 z-[100] rounded-xl bg-[#0b1023]/95 backdrop-blur-xl border border-[var(--blue-border)] shadow-[0_12px_35px_rgba(30,110,255,0.3)] p-3.5 flex items-start gap-3 animate-fadeIn"
        >
          <div
            onClick={() => {
              const target = liveToast
              setLiveToast(null)
              void markSingleAsRead(target)
            }}
            className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer"
          >
            <div
              className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center border ${
                liveToast.type === 'discussion'
                  ? 'bg-[var(--blue-glow)]/15 border-[var(--blue-border)]/50 text-[var(--blue-glow)]'
                  : 'bg-[var(--red-action)]/15 border-[var(--red-action)]/50 text-[var(--red-glow)]'
              }`}
            >
              {liveToast.type === 'discussion' ? (
                <MessageCircle className="w-4 h-4" />
              ) : liveToast.type === 'course' ? (
                <Megaphone className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-[var(--blue-glow)] uppercase tracking-wider mb-0.5">
                {liveToast.type === 'discussion'
                  ? 'New Mention'
                  : liveToast.type === 'course'
                  ? 'New Announcement'
                  : 'Notification'}
              </p>
              <p className="text-xs text-white font-medium leading-relaxed line-clamp-2">
                {liveToast.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            aria-label="Dismiss notification"
            className="shrink-0 p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
