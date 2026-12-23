'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ShieldCheck } from 'lucide-react'
import { MicrosoftAuthButton } from '@/components/auth/MicrosoftAuthButton'
import { getAuthErrorMessage, type BilingualAuthMessage } from '@/lib/auth/errors'

function QueryOAuthErrorBanner({ dismissed }: { dismissed: boolean }) {
  const searchParams = useSearchParams()
  const queryErrorParam = searchParams.get('error')
  if (dismissed || !queryErrorParam) return null

  const msg = getAuthErrorMessage(queryErrorParam)
  if (!msg) return null

  return (
    <div
      role="alert"
      suppressHydrationWarning
      className="mb-6 p-3.5 rounded-lg bg-red-500/10 border border-red-500/40 text-red-300 text-xs font-medium text-center space-y-1.5"
    >
      <p>{msg.en}</p>
      <p dir="rtl" className="text-[11px] text-red-200/90 leading-relaxed">
        {msg.ar}
      </p>
    </div>
  )
}

export default function LoginPage() {
  const [oauthError, setOauthError] = useState<BilingualAuthMessage | null>(null)
  const [dismissedQueryError, setDismissedQueryError] = useState(false)

  return (
    <div suppressHydrationWarning className="lms-card p-8 shadow-[0_0_30px_rgba(46,111,217,0.2)]">
      <div suppressHydrationWarning className="text-center mb-7">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.png"
          alt="Cs Lords Logo"
          className="w-16 h-16 mx-auto object-contain drop-shadow-[0_0_15px_rgba(30,144,255,0.6)] mb-3"
        />
        <h1 className="text-2xl font-extrabold text-white tracking-wide">
          Welcome to <span className="glow-heading">Cs Lords</span>
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-2 leading-relaxed">
          Ahram Canadian University · Faculty of Computer Science
        </p>
      </div>

      {oauthError ? (
        <div
          role="alert"
          suppressHydrationWarning
          className="mb-6 p-3.5 rounded-lg bg-red-500/10 border border-red-500/40 text-red-300 text-xs font-medium text-center space-y-1.5"
        >
          <p>{oauthError.en}</p>
          <p dir="rtl" className="text-[11px] text-red-200/90 leading-relaxed">
            {oauthError.ar}
          </p>
        </div>
      ) : (
        <Suspense fallback={null}>
          <QueryOAuthErrorBanner dismissed={dismissedQueryError} />
        </Suspense>
      )}

      <MicrosoftAuthButton
        source="login"
        showDivider={false}
        onStart={() => {
          setDismissedQueryError(true)
        }}
        onError={(msg) => setOauthError(msg)}
      />

      <div
        suppressHydrationWarning
        className="mt-6 pt-5 border-t border-slate-700/60 space-y-2 text-center"
      >
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--blue-icon)]">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Existing accounts are linked automatically</span>
        </div>
        <p dir="rtl" className="text-[11px] text-[var(--text-secondary)]/85 leading-relaxed">
          سجّل الدخول أو أنشئ حسابك تلقائياً باستخدام إيميلك الجامعي على Microsoft (@acu.edu.eg)
        </p>
      </div>
    </div>
  )
}
