'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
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
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [oauthError, setOauthError] = useState<BilingualAuthMessage | null>(null)
  const [dismissedQueryError, setDismissedQueryError] = useState(false)
  const [resetMessage, setResetMessage] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isResetting, setIsResetting] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setOauthError(null)
    setDismissedQueryError(true)
    setIsLoading(true)

    try {
      const { data: loginData, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (signInError) {
        setError(signInError.message)
        setIsLoading(false)
        return
      }

      if (loginData?.user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('account_status')
          .eq('id', loginData.user.id)
          .maybeSingle()

        if (profile?.account_status === 'suspended') {
          await supabase.auth.signOut({ scope: 'local' })
          setIsLoading(false)
          router.push('/suspended')
          return
        }

        if (!profile || profile.account_status !== 'verified') {
          setIsLoading(false)
          router.push('/pending-verification')
          return
        }
      }

      router.push('/home')
      router.refresh()
    } catch {
      setError('An unexpected error occurred.')
      setIsLoading(false)
    }
  }

  const handleResetPassword = async () => {
    if (!email) {
      setError('Please enter your email address to reset password.')
      return
    }
    setIsResetting(true)
    setError(null)
    setOauthError(null)
    setResetMessage(null)

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/settings`,
    })

    setIsResetting(false)
    if (resetError) {
      setError(resetError.message)
    } else {
      setResetMessage('Password reset link sent to your email.')
    }
  }

  return (
    <div suppressHydrationWarning className="lms-card p-8 shadow-[0_0_30px_rgba(46,111,217,0.2)]">
      <div suppressHydrationWarning className="text-center mb-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.png"
          alt="Cs Lords Logo"
          className="w-16 h-16 mx-auto object-contain drop-shadow-[0_0_15px_rgba(30,144,255,0.6)] mb-3"
        />
        <h1 className="text-2xl font-extrabold text-white tracking-wide">
          Welcome to <span className="glow-heading">Cs Lords</span>
        </h1>
      </div>

      {error && (
        <div
          role="alert"
          suppressHydrationWarning
          className="mb-6 p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-400 text-xs font-medium text-center"
        >
          {error}
        </div>
      )}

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

      {resetMessage && (
        <div
          role="status"
          suppressHydrationWarning
          className="mb-6 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 text-xs font-medium text-center"
        >
          {resetMessage}
        </div>
      )}

      <form suppressHydrationWarning onSubmit={handleLogin} className="space-y-5">
        <Input
          label="Email Address"
          type="email"
          required
          placeholder="student@acu.edu.eg"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <div suppressHydrationWarning>
          <Input
            label="Password"
            type="password"
            required
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <div suppressHydrationWarning className="flex justify-end mt-1.5">
            <button
              suppressHydrationWarning
              type="button"
              onClick={handleResetPassword}
              disabled={isResetting}
              className="text-[11px] text-[var(--blue-glow)] hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--blue-glow)] rounded"
            >
              Forgot password?
            </button>
          </div>
        </div>

        <Button type="submit" isLoading={isLoading} className="w-full">
          Sign In <ArrowRight className="w-4 h-4" />
        </Button>
      </form>

      <div suppressHydrationWarning className="mt-5">
        <MicrosoftAuthButton
          source="login"
          disabled={isLoading || isResetting}
          onStart={() => {
            setError(null)
            setResetMessage(null)
            setDismissedQueryError(true)
          }}
          onError={(msg) => setOauthError(msg)}
        />
      </div>

      <div suppressHydrationWarning className="mt-6 text-center border-t border-slate-700/60 pt-6">
        <p suppressHydrationWarning className="text-xs text-[var(--text-secondary)]">
          Don&apos;t have an account?{' '}
          <Link
            suppressHydrationWarning
            href="/register"
            className="text-[var(--blue-glow)] font-semibold hover:underline"
          >
            Register here
          </Link>
        </p>
      </div>
    </div>
  )
}
