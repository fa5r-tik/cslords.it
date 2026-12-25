'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { NotificationBell } from '@/components/notifications/NotificationBell'
import { GlobalSearch } from './GlobalSearch'
import { UserRole } from '@/types/database.types'
import { academicYearLabel } from '@/lib/utils/academic'
import {
  Home,
  BookOpen,
  LayoutDashboard,
  GraduationCap,
  User,
  LogOut,
  Shield,
  Users,
  Settings,
  Menu,
  X,
  ChevronDown,
  Calendar,
  BookCheck,
  MessageCircle,
  MoreHorizontal,
} from 'lucide-react'

export function Navbar() {
  const [user, setUser] = useState<{ id: string; email: string } | null>(null)
  const [profile, setProfile] = useState<{
    full_name: string | null
    role: UserRole
    avatar_url: string | null
    student_id?: string | null
    academic_year?: number | null
  } | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [adminMenuOpen, setAdminMenuOpen] = useState(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [unreadChatCount, setUnreadChatCount] = useState(0)

  const headerRef = useRef<HTMLElement>(null)
  const router = useRouter()
  const pathname = usePathname()
  const pathnameRef = useRef<string>(pathname)
  const supabase = createClient()

  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  useEffect(() => {
    if (!user?.id) return
    const chatChannel = supabase
      .channel(`navbar_chat_badge_${user.id}_${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
        },
        (payload) => {
          const newMsg = payload.new as { user_id?: string }
          if (newMsg?.user_id !== user.id && pathnameRef.current !== '/chat') {
            setUnreadChatCount((c) => Math.min(c + 1, 99))
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(chatChannel)
    }
  }, [user?.id, supabase])

  const showChatBadge = pathname !== '/chat' && unreadChatCount > 0

  useEffect(() => {
    let active = true

    async function syncMicrosoftAvatarIfDue() {
      try {
        const storageKey = 'cslords_ms_sync_ts'
        const lastSync = Number(window.sessionStorage.getItem(storageKey) || '0')
        if (Date.now() - lastSync < 15_000) {
          return
        }
        window.sessionStorage.setItem(storageKey, String(Date.now()))

        const res = await fetch('/api/profile/microsoft-sync', {
          method: 'POST',
          cache: 'no-store',
        })
        if (!res.ok || !active) return

        const payload = (await res.json()) as {
          synced?: boolean
          updated?: boolean
          fullName?: string | null
          avatarUrl?: string | null
        }

        if (payload.synced && payload.updated && active) {
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  full_name:
                    payload.fullName !== undefined ? payload.fullName : prev.full_name,
                  avatar_url:
                    payload.avatarUrl !== undefined ? payload.avatarUrl : prev.avatar_url,
                }
              : prev
          )
          window.dispatchEvent(
            new CustomEvent('cslords:profile-synced', {
              detail: {
                fullName: payload.fullName ?? null,
                avatarUrl: payload.avatarUrl ?? null,
              },
            })
          )
        }
      } catch {
        // Non-fatal background sync error
      }
    }

    async function getProfile() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!active) return
      if (user) {
        setUser({ id: user.id, email: user.email! })
        const { data } = await supabase
          .from('profiles')
          .select('full_name, role, avatar_url, student_id, academic_year')
          .eq('id', user.id)
          .single()

        if (!active) return
        if (data) {
          setProfile(data)
        }
        void syncMicrosoftAvatarIfDue()
      }
    }

    void getProfile()

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncMicrosoftAvatarIfDue()
      }
    }

    window.addEventListener('focus', handleVisibilityOrFocus)
    document.addEventListener('visibilitychange', handleVisibilityOrFocus)

    return () => {
      active = false
      window.removeEventListener('focus', handleVisibilityOrFocus)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
    }
  }, [supabase, pathname])

  // Close navbar dropdowns/menus on click-outside or Escape
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
        setAdminMenuOpen(false)
        setMoreMenuOpen(false)
        setMobileNavOpen(false)
      }
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        setAdminMenuOpen(false)
        setMoreMenuOpen(false)
        setMobileNavOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [])

  const handleSignOut = async () => {
    try {
      window.sessionStorage.removeItem('cslords_ms_sync_ts')
      await fetch('/api/profile/microsoft-sync', { method: 'DELETE' })
    } catch {
      // Non-fatal cleanup error
    }
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const primaryNavItems = [
    { label: 'Home', href: '/home', icon: Home },
    { label: 'My Courses', href: '/courses', icon: BookOpen },
    { label: 'My Semester', href: '/my-semester', icon: GraduationCap },
    { label: 'My Schedule', href: '/my-schedule', icon: Calendar },
    { label: 'Chat', href: '/chat', icon: MessageCircle },
    { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  ]

  const isLinkActive = (href: string) => {
    if (href === '/home') return pathname === '/home'
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const fullDisplayName = profile?.full_name?.trim() || user?.email.split('@')[0] || 'User'
  const shortDisplayName = (() => {
    const parts = fullDisplayName.split(/\s+/).filter(Boolean)
    if (parts.length <= 2) return fullDisplayName
    return `${parts[0]} ${parts[1]}`
  })()

  // Items collapsed into the "More" dropdown below xl (1280px) so Navbar never overlaps Search or right controls
  const overflowItemsMd = primaryNavItems.slice(3) // My Schedule, Chat, Dashboard
  const overflowItemsLg = primaryNavItems.slice(4) // Chat, Dashboard
  const anyMoreActiveBelowLg = overflowItemsMd.some((item) => isLinkActive(item.href))
  const anyMoreActiveAtLg = overflowItemsLg.some((item) => isLinkActive(item.href))

  return (
    <header
      ref={headerRef}
      suppressHydrationWarning
      className="sticky top-0 z-40 w-full border-b border-[var(--blue-border)]/30 bg-[var(--bg-primary)]/90 backdrop-blur-md"
    >
      <div
        suppressHydrationWarning
        className="flex h-16 items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6"
      >
        {/* Left Side: Hamburger (Mobile) + Logo + Responsive Primary Nav Links */}
        <div
          suppressHydrationWarning
          className="flex items-center gap-1.5 sm:gap-2.5 lg:gap-3 min-w-0 flex-1"
        >
          {user && (
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(!mobileNavOpen)
                setAdminMenuOpen(false)
                setMenuOpen(false)
                setMoreMenuOpen(false)
              }}
              className="md:hidden p-2 text-slate-300 hover:text-white rounded-lg hover:bg-[var(--bg-secondary)] transition shrink-0 cursor-pointer"
              aria-label="Toggle Navigation"
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          )}

          <Link href={user ? '/home' : '/'} className="flex items-center gap-2 group shrink-0">
            <img
              src="/logo.png"
              alt="Cs Lords Logo"
              className="h-8 sm:h-9 w-auto object-contain transition-transform group-hover:scale-105 drop-shadow-[0_0_10px_rgba(30,144,255,0.5)]"
            />
            <span className="text-base sm:text-lg font-extrabold tracking-wider text-white whitespace-nowrap">
              CS <span className="glow-heading">LORDS</span>
            </span>
          </Link>

          {/* Desktop / Tablet Primary Navigation with "More" Collapse */}
          {user && (
            <nav
              aria-label="Primary Navigation"
              className="hidden md:flex items-center gap-1 lg:gap-1.5 ml-2 lg:ml-4 min-w-0"
            >
              {primaryNavItems.map((item, idx) => {
                const Icon = item.icon
                const active = isLinkActive(item.href)
                // Always visible on md+: idx 0, 1, 2
                // Visible on lg+ (1024px+): idx 3 (My Schedule)
                // Visible on xl+ (1280px+): idx 4, 5 (Chat, Dashboard)
                const responsiveVisibility =
                  idx <= 2
                    ? 'flex'
                    : idx === 3
                    ? 'hidden lg:flex'
                    : 'hidden xl:flex'

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      if (item.href === '/chat') setUnreadChatCount(0)
                    }}
                    className={`${responsiveVisibility} relative items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 transition-all duration-150 ${
                      active
                        ? 'bg-[var(--red-action)]/20 text-white font-bold text-[var(--red-glow)] border border-[var(--red-action)]/40 shadow-[0_0_12px_rgba(255,32,32,0.25)]'
                        : 'text-[var(--text-secondary)] font-medium hover:text-white hover:bg-[var(--bg-secondary)]/70'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[var(--red-glow)]' : 'text-[var(--blue-icon)]'
                      }`}
                    />
                    <span>{item.label}</span>
                    {item.href === '/chat' && showChatBadge && (
                      <span
                        title={`${unreadChatCount} new message(s)`}
                        className="ml-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[var(--red-action)] text-[9px] font-bold text-white shadow-[0_0_8px_var(--red-glow)] animate-pulse"
                      >
                        {unreadChatCount > 9 ? '9+' : unreadChatCount}
                      </span>
                    )}
                  </Link>
                )
              })}

              {/* "More" Dropdown for medium & compact laptop widths (md to xl) */}
              <div className="relative xl:hidden shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen((prev) => !prev)
                    setAdminMenuOpen(false)
                    setMenuOpen(false)
                  }}
                  aria-expanded={moreMenuOpen}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition cursor-pointer ${
                    anyMoreActiveAtLg
                      ? 'bg-[var(--red-action)]/20 text-white font-bold border border-[var(--red-action)]/40'
                      : anyMoreActiveBelowLg
                      ? 'bg-[var(--red-action)]/20 lg:bg-transparent text-white lg:text-[var(--text-secondary)] font-bold lg:font-medium border border-[var(--red-action)]/40 lg:border-transparent lg:hover:text-white lg:hover:bg-[var(--bg-secondary)]/70'
                      : 'text-[var(--text-secondary)] font-medium hover:text-white hover:bg-[var(--bg-secondary)]/70'
                  }`}
                >
                  <MoreHorizontal className="w-4 h-4 text-[var(--blue-icon)]" />
                  <span>More</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      moreMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {moreMenuOpen && (
                  <div className="absolute left-0 mt-2 w-48 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-xl bg-[var(--bg-secondary)] border border-[var(--blue-border)] shadow-[0_0_25px_rgba(46,111,217,0.25)] py-1.5 z-50 animate-fadeIn">
                    {overflowItemsMd.map((item, idx) => {
                      const Icon = item.icon
                      const active = isLinkActive(item.href)
                      // Hide My Schedule from "More" at lg+ because it's already inline at lg+
                      const visibilityClass = idx === 0 ? 'flex lg:hidden' : 'flex'
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => {
                            setMoreMenuOpen(false)
                            if (item.href === '/chat') setUnreadChatCount(0)
                          }}
                          className={`${visibilityClass} items-center gap-2.5 px-3.5 py-2 text-xs font-semibold transition ${
                            active
                              ? 'text-[var(--red-glow)] bg-[var(--red-action)]/15'
                              : 'text-slate-200 hover:text-white hover:bg-slate-800/60'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? 'text-[var(--red-glow)]' : 'text-[var(--blue-icon)]'
                            }`}
                          />
                          <span className="flex-1">{item.label}</span>
                          {item.href === '/chat' && showChatBadge && (
                            <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[var(--red-action)] text-[9px] font-bold text-white shadow-[0_0_8px_var(--red-glow)]">
                              {unreadChatCount > 9 ? '9+' : unreadChatCount}
                            </span>
                          )}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>
            </nav>
          )}
        </div>

        {/* Right Side: GlobalSearch + Admin Dropdown + Notification Bell + User Profile */}
        {user ? (
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <GlobalSearch />

            {/* Admin Console Dropdown Menu - Strictly visible ONLY to Administrators */}
            {profile?.role === 'admin' && (
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen(!adminMenuOpen)
                    setMenuOpen(false)
                    setMoreMenuOpen(false)
                  }}
                  aria-expanded={adminMenuOpen}
                  className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-bold transition-all shadow-[0_0_12px_rgba(245,158,11,0.2)] cursor-pointer"
                >
                  <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="hidden sm:inline">Admin</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-amber-400 transition-transform ${
                      adminMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {adminMenuOpen && (
                  <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-xl bg-[var(--bg-secondary)] border border-amber-500/40 shadow-[0_0_25px_rgba(245,158,11,0.25)] py-2 z-50 animate-fadeIn">
                    <div className="px-4 py-1.5 border-b border-amber-500/20 mb-1">
                      <p className="text-[10px] uppercase font-extrabold tracking-wider text-amber-400">
                        Admin Console
                      </p>
                    </div>

                    <Link
                      href="/admin"
                      onClick={() => setAdminMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-200 hover:text-amber-300 hover:bg-amber-500/10 transition"
                    >
                      <Shield className="w-4 h-4 text-amber-400 shrink-0" /> Platform Stats
                    </Link>

                    <Link
                      href="/admin/academic-structure"
                      onClick={() => setAdminMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-200 hover:text-amber-300 hover:bg-amber-500/10 transition"
                    >
                      <Settings className="w-4 h-4 text-amber-400 shrink-0" /> Academic Structure
                    </Link>

                    <Link
                      href="/admin/courses"
                      onClick={() => setAdminMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-200 hover:text-amber-300 hover:bg-amber-500/10 transition"
                    >
                      <BookOpen className="w-4 h-4 text-amber-400 shrink-0" /> Courses &amp; Semesters
                    </Link>

                    <Link
                      href="/admin/enrollments"
                      onClick={() => setAdminMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-200 hover:text-amber-300 hover:bg-amber-500/10 transition"
                    >
                      <BookCheck className="w-4 h-4 text-amber-400 shrink-0" /> Enrollments
                    </Link>

                    <Link
                      href="/admin/users"
                      onClick={() => setAdminMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-200 hover:text-amber-300 hover:bg-amber-500/10 transition"
                    >
                      <Users className="w-4 h-4 text-amber-400 shrink-0" /> User Management
                    </Link>
                  </div>
                )}
              </div>
            )}

            <NotificationBell />

            {/* Profile Menu Trigger */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(!menuOpen)
                  setAdminMenuOpen(false)
                  setMoreMenuOpen(false)
                }}
                aria-expanded={menuOpen}
                title={fullDisplayName}
                className="flex items-center gap-2 p-1 sm:p-1.5 rounded-full border border-[var(--blue-border)]/50 hover:border-[var(--blue-border)] bg-[var(--bg-secondary)] hover:shadow-[0_0_12px_var(--blue-glow)] transition-all max-w-[200px] cursor-pointer"
              >
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt="Avatar"
                    className="w-8 h-8 rounded-full object-cover border border-[var(--blue-border)] shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[var(--red-action)] to-[var(--blue-glow)] flex items-center justify-center font-bold text-white text-xs shrink-0">
                    {fullDisplayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="hidden lg:inline-block text-xs font-semibold text-white px-1 truncate max-w-[125px] whitespace-nowrap">
                  {shortDisplayName}
                </span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-xl bg-[var(--bg-secondary)] border border-[var(--blue-border)] shadow-[0_0_25px_rgba(46,111,217,0.25)] py-2 z-50 animate-fadeIn">
                  <div className="px-4 py-2 border-b border-slate-700/60">
                    <p
                      title={fullDisplayName}
                      className="text-xs font-semibold text-white line-clamp-2 break-words"
                    >
                      {fullDisplayName}
                    </p>
                    <p className="text-[10px] text-[var(--text-secondary)] truncate mt-0.5">
                      {user.email}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      {profile?.role === 'admin' && (
                        <span className="inline-block text-[10px] uppercase font-extrabold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-[0_0_8px_rgba(245,158,11,0.2)]">
                          ADMIN
                        </span>
                      )}
                      <span className="inline-block text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-[var(--red-action)]/20 text-[var(--red-glow)] border border-[var(--red-action)]/30">
                        {profile?.role || 'student'}
                      </span>
                      {profile?.role === 'student' && profile?.academic_year && (
                        <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded bg-[var(--blue-glow)]/15 text-[var(--blue-glow)] border border-[var(--blue-border)]/40">
                          {academicYearLabel(profile.academic_year)}
                        </span>
                      )}
                      {profile?.student_id && (
                        <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded bg-[var(--blue-glow)]/10 text-[var(--blue-glow)] border border-[var(--blue-border)]/30">
                          ID: {profile.student_id}
                        </span>
                      )}
                    </div>
                  </div>

                  <Link
                    href="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs text-slate-200 hover:text-white hover:bg-slate-800/60 transition"
                  >
                    <User className="w-4 h-4 text-[var(--blue-icon)]" /> Profile
                  </Link>

                  <Link
                    href="/settings"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs text-slate-200 hover:text-white hover:bg-slate-800/60 transition"
                  >
                    <Settings className="w-4 h-4 text-[var(--blue-icon)]" /> Settings
                  </Link>

                  <div className="border-t border-slate-700/60 mt-1 pt-1">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-2.5 px-4 py-2 text-xs text-red-400 hover:bg-red-500/10 transition text-left cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" /> Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 shrink-0">
            <Link href="/login" className="btn-primary text-xs">
              Sign In
            </Link>
          </div>
        )}
      </div>

      {/* Mobile Navigation Drawer Banner */}
      {user && mobileNavOpen && (
        <div className="md:hidden border-t border-[var(--blue-border)]/30 bg-[var(--bg-primary)]/95 backdrop-blur-xl px-4 py-3 max-h-[calc(100dvh-4rem)] overflow-y-auto space-y-1.5 animate-fadeIn">
          {primaryNavItems.map((item) => {
            const Icon = item.icon
            const active = isLinkActive(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => {
                  setMobileNavOpen(false)
                  if (item.href === '/chat') setUnreadChatCount(0)
                }}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? 'bg-[var(--red-action)]/20 text-white border-l-2 border-[var(--red-action)] text-[var(--red-glow)]'
                    : 'text-[var(--text-secondary)] hover:text-white hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 ${
                    active ? 'text-[var(--red-glow)]' : 'text-[var(--blue-icon)]'
                  }`}
                />
                <span className="flex-1">{item.label}</span>
                {item.href === '/chat' && showChatBadge && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-4 px-1.5 rounded-full bg-[var(--red-action)] text-[10px] font-bold text-white shadow-[0_0_8px_var(--red-glow)]">
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </Link>
            )
          })}
        </div>
      )}
    </header>
  )
}
