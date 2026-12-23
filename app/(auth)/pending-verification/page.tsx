'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/Button'
import { Clock, LogOut, RefreshCw, ShieldCheck } from 'lucide-react'

export default function PendingVerificationPage() {
  const [email, setEmail] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    let active = true
    async function loadUser() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!active) return
      if (!user) {
        router.replace('/login')
        return
      }
      setEmail(user.email ?? null)

      const { data: profile } = await supabase
        .from('profiles')
        .select('account_status')
        .eq('id', user.id)
        .maybeSingle()

      if (!active) return
      if (profile?.account_status === 'verified') {
        router.replace('/home')
      } else if (profile?.account_status === 'suspended') {
        await supabase.auth.signOut({ scope: 'local' })
        router.replace('/suspended')
      }
    }

    void loadUser()
    return () => {
      active = false
    }
  }, [router, supabase])

  const handleRefreshStatus = async () => {
    setChecking(true)
    setStatusMessage(null)

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        router.replace('/login')
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('account_status')
        .eq('id', user.id)
        .maybeSingle()

      if (profile?.account_status === 'verified') {
        router.replace('/home')
        router.refresh()
        return
      }

      if (profile?.account_status === 'suspended') {
        await supabase.auth.signOut({ scope: 'local' })
        router.replace('/suspended')
        return
      }

      setStatusMessage(
        'Your account is still awaiting administrative review. Please check back later.'
      )
    } finally {
      setChecking(false)
    }
  }

  const handleSignOut = async () => {
    setSigningOut(true)
    await supabase.auth.signOut({ scope: 'local' })
    router.replace('/login')
    router.refresh()
  }

  return (
    <div
      suppressHydrationWarning
      className="lms-card p-8 shadow-[0_0_35px_rgba(46,111,217,0.22)] text-center space-y-6"
    >
      <div className="mx-auto w-16 h-16 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.25)]">
        <Clock className="w-8 h-8 text-amber-400" />
      </div>

      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--blue-glow)]/10 border border-[var(--blue-border)]/40 text-[11px] font-semibold text-[var(--blue-glow)]">
          <ShieldCheck className="w-3.5 h-3.5" /> ACU Identity Authenticated
        </div>
        <h1 className="text-2xl font-extrabold text-white tracking-wide">
          Account <span className="glow-heading">Pending Verification</span>
        </h1>
        {email && (
          <p className="text-xs font-mono text-[var(--blue-icon)] break-all">{email}</p>
        )}
      </div>

      <div className="space-y-3 text-xs text-[var(--text-secondary)] leading-relaxed bg-[var(--bg-primary)]/50 border border-[var(--blue-border)]/30 rounded-xl p-4">
        <p>
          Your organizational Microsoft account has been authenticated, and your CS Lords
          profile is awaiting verification and academic role classification before course
          access is unlocked.
        </p>
        <p dir="rtl" className="text-slate-300 border-t border-slate-700/60 pt-3">
          تم التحقق من حساب Microsoft الجامعي بنجاح، وحسابك قيد المراجعة والتصنيف الأكاديمي
          من قبل الإدارة قبل تفعيل الوصول إلى المقررات والمحتوى.
        </p>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
          {statusMessage}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <Button
          type="button"
          variant="secondary"
          isLoading={checking}
          onClick={handleRefreshStatus}
          className="flex-1 text-xs"
        >
          <RefreshCw className="w-4 h-4" /> Check Status
        </Button>

        <Button
          type="button"
          variant="ghost"
          isLoading={signingOut}
          onClick={handleSignOut}
          className="flex-1 text-xs border border-slate-700/60"
        >
          <LogOut className="w-4 h-4" /> Sign Out
        </Button>
      </div>

      <p className="text-[11px] text-slate-400">
        Need help? Contact{' '}
        <a
          href="mailto:support@cslords.it"
          className="text-[var(--blue-glow)] hover:underline"
        >
          support@cslords.it
        </a>
      </p>
    </div>
  )
}
