'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { updateOwnProfileAction } from './actions'
import { Save, CheckCircle2, GraduationCap, Lock, AlertCircle } from 'lucide-react'
import { academicYearLabel } from '@/lib/utils/academic'
import type { Database } from '@/types/database.types'

type ProfileRow = Database['public']['Tables']['profiles']['Row']

export default function ProfilePage() {
  const [profile, setProfile] = useState<ProfileRow | null>(null)
  const [bio, setBio] = useState('')
  const [saving, setSaving] = useState(false)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    let active = true
    async function loadProfile() {
      setLoading(true)
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || !active) return

      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()

      if (data && active) {
        setProfile(data)
        setBio(data.bio || '')
      }

      if (active) {
        setLoading(false)
      }
    }

    const handleProfileSynced = (event: Event) => {
      const detail = (
        event as CustomEvent<{ fullName?: string | null; avatarUrl?: string | null }>
      ).detail
      if (!detail) return
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              full_name: detail.fullName !== undefined ? detail.fullName : prev.full_name,
              avatar_url: detail.avatarUrl !== undefined ? detail.avatarUrl : prev.avatar_url,
            }
          : prev
      )
    }

    void loadProfile()
    window.addEventListener('cslords:profile-synced', handleProfileSynced)
    return () => {
      active = false
      window.removeEventListener('cslords:profile-synced', handleProfileSynced)
    }
  }, [supabase])

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!profile) return
    setSaving(true)
    setSuccessMsg(null)
    setErrorMsg(null)

    const result = await updateOwnProfileAction({
      bio,
    })

    setSaving(false)
    if (result.success) {
      if (result.profile) {
        setProfile((prev) => (prev ? { ...prev, ...result.profile } : prev))
        setBio(result.profile.bio || '')
      }
      setSuccessMsg('Profile updated successfully!')
      router.refresh()
      setTimeout(() => setSuccessMsg(null), 3000)
    } else {
      setErrorMsg(result.error || 'Failed to update profile.')
    }
  }

  if (loading) {
    return (
      <div suppressHydrationWarning className="space-y-6">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div suppressHydrationWarning className="max-w-3xl mx-auto space-y-6 animate-fadeIn">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-wide">
          Account <span className="glow-heading">Profile</span>
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          Manage your personal details, biography, and public profile avatar.
        </p>
      </div>

      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[var(--bg-secondary)] via-[var(--bg-primary)] to-[var(--red-action)]/20 p-6 sm:p-8 border border-[var(--blue-border)]/40 shadow-[0_0_20px_rgba(46,111,217,0.15)] space-y-6">
        <div className="relative z-10 space-y-6">
          {/* Header Avatar Display */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-700/60">
            <div className="flex items-center gap-4">
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt="Profile Avatar"
                  className="w-16 h-16 rounded-full object-cover border-2 border-[var(--blue-border)] shadow-[0_0_15px_var(--blue-glow)]"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[var(--red-action)] to-[var(--blue-glow)] flex items-center justify-center font-extrabold text-white text-xl border-2 border-[var(--blue-border)] shadow-[0_0_15px_var(--blue-glow)]">
                  {profile?.full_name?.charAt(0) || profile?.email?.charAt(0) || 'U'}
                </div>
              )}

              <div>
                <h2 className="text-lg font-bold text-white">{profile?.full_name || 'User'}</h2>
                <p className="text-xs text-slate-400">{profile?.email}</p>
                <div className="mt-1 flex flex-wrap gap-1.5 items-center">
                  <Badge variant="red">{profile?.role}</Badge>
                  {profile?.student_id && (
                    <Badge variant="blue">ID: {profile.student_id}</Badge>
                  )}
                </div>
              </div>
            </div>

            {/* Academic Classification Info Badge */}
            {profile?.student_id && (
              <div className="p-3 rounded-xl bg-[var(--bg-primary)]/80 border border-[var(--blue-border)]/40 text-xs space-y-1 sm:text-right shrink-0">
                <div className="flex items-center sm:justify-end gap-1.5 font-bold text-[var(--blue-glow)]">
                  <GraduationCap className="w-4 h-4" /> Academic Classification
                </div>
                <p className="text-white font-semibold">
                  {academicYearLabel(profile.academic_year)}
                </p>
                <p className="text-[11px] text-slate-400">
                  {profile.department || 'Computer Science'} (Semester {profile.semester || 1})
                </p>
              </div>
            )}
          </div>

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> {successMsg}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-400 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
            </div>
          )}

          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                Full Name (Read-only)
              </label>
              <input
                disabled
                readOnly
                aria-readonly="true"
                value={profile?.full_name || ''}
                placeholder="Synced on Microsoft sign-in"
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm text-slate-500 cursor-not-allowed"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Synced from your ACU Microsoft account and cannot be edited manually.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                Email Address (Read-only)
              </label>
              <input
                disabled
                readOnly
                aria-readonly="true"
                value={profile?.email || ''}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm text-slate-500 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                Biography / Intro
              </label>
              <textarea
                rows={3}
                placeholder="Tell others about your learning goals or background..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full bg-[var(--bg-primary)]/40 backdrop-blur-md border border-[var(--blue-border)]/40 rounded-lg p-3 text-xs text-white placeholder-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--blue-border)]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                Profile Photo (Read-only)
              </label>
              <input
                disabled
                readOnly
                aria-readonly="true"
                value={
                  profile?.avatar_url
                    ? 'Synced from your ACU Microsoft account'
                    : 'Default initial avatar (no Microsoft photo set)'
                }
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm text-slate-500 cursor-not-allowed"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Updates automatically when you change or remove your photo on Microsoft.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-700/60 flex justify-end">
              <Button type="submit" isLoading={saving} className="text-xs">
                <Save className="w-4 h-4" /> Save Profile Changes
              </Button>
            </div>
          </form>
        </div>

        {/* Decorative Grid Lines */}
        <div className="absolute right-0 top-0 bottom-0 w-1/3 opacity-10 bg-[radial-gradient(#1e90ff_1px,transparent_1px)] [background-size:14px_14px] pointer-events-none" />
      </div>
    </div>
  )
}
