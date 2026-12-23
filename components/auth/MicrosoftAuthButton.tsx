'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  getAuthErrorMessage,
  mapOAuthInitiationError,
  type BilingualAuthMessage,
} from '@/lib/auth/errors'
import {
  OAUTH_NEXT_COOKIE_NAME,
  OAUTH_SOURCE_COOKIE_NAME,
  sanitizeRedirectPath,
} from '@/lib/auth/redirects'

interface MicrosoftAuthButtonProps {
  source: 'login' | 'register'
  disabled?: boolean
  nextPath?: string | null
  onError: (message: BilingualAuthMessage | null) => void
  onStart?: () => void
}

type OAuthStatus = 'idle' | 'loading' | 'redirecting'

function MicrosoftLogo() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 21 21"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  )
}

function setOAuthStateCookie(name: string, value: string | null) {
  const secureFlag = window.location.protocol === 'https:' ? '; Secure' : ''
  if (!value) {
    document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${secureFlag}`
    return
  }
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=600; SameSite=Lax${secureFlag}`
}

export function MicrosoftAuthButton({
  source,
  disabled = false,
  nextPath = null,
  onError,
  onStart,
}: MicrosoftAuthButtonProps) {
  const [status, setStatus] = useState<OAuthStatus>('idle')
  const inFlightRef = useRef(false)
  const supabase = createClient()

  // Reset state if user returns via browser back/forward cache (bfcache)
  useEffect(() => {
    const handlePageShow = () => {
      inFlightRef.current = false
      setStatus('idle')
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [])

  const isBusy = status !== 'idle'

  const handleMicrosoftSignIn = async () => {
    if (inFlightRef.current || disabled || isBusy) {
      return
    }

    inFlightRef.current = true
    setStatus('loading')
    onError(null)
    onStart?.()

    try {
      const origin = window.location.origin
      const callbackUrl = `${origin}/auth/callback`

      const queryNext =
        nextPath ?? new URLSearchParams(window.location.search).get('next')
      const validatedNext = queryNext ? sanitizeRedirectPath(queryNext, '/home') : null
      setOAuthStateCookie(OAUTH_NEXT_COOKIE_NAME, validatedNext)
      setOAuthStateCookie(OAUTH_SOURCE_COOKIE_NAME, source)

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'azure',
        options: {
          scopes: 'email openid profile',
          redirectTo: callbackUrl,
        },
      })

      if (error || !data?.url) {
        const mappedCode = mapOAuthInitiationError(error)
        onError(getAuthErrorMessage(mappedCode))
        inFlightRef.current = false
        setStatus('idle')
        return
      }

      setStatus('redirecting')
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : undefined
      const mappedCode = mapOAuthInitiationError({ message })
      onError(getAuthErrorMessage(mappedCode))
      inFlightRef.current = false
      setStatus('idle')
    }
  }

  return (
    <div suppressHydrationWarning className="space-y-4">
      <div className="relative flex items-center justify-center">
        <div className="w-full border-t border-slate-700/60" />
        <span className="px-3 text-[11px] font-semibold uppercase tracking-widest text-[var(--text-secondary)]/80 bg-[#0a1020] rounded">
          OR
        </span>
        <div className="w-full border-t border-slate-700/60" />
      </div>

      <button
        suppressHydrationWarning
        type="button"
        onClick={handleMicrosoftSignIn}
        disabled={disabled || isBusy}
        aria-label="Continue with Microsoft"
        aria-busy={isBusy}
        className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#0a1020]/80 backdrop-blur-md border border-[var(--blue-border)]/60 hover:border-[var(--blue-glow)] hover:bg-[var(--bg-secondary)]/90 hover:shadow-[0_0_18px_rgba(30,144,255,0.28)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue-glow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-primary)] disabled:opacity-55 disabled:cursor-not-allowed transition-all duration-200"
      >
        {isBusy ? (
          <>
            <span
              className="animate-spin rounded-full h-4 w-4 border-2 border-[var(--blue-glow)] border-t-transparent"
              aria-hidden="true"
            />
            <span>
              {status === 'redirecting'
                ? 'Redirecting to Microsoft...'
                : 'Connecting to Microsoft...'}
            </span>
          </>
        ) : (
          <>
            <MicrosoftLogo />
            <span>Continue with Microsoft</span>
          </>
        )}
      </button>

      <p className="text-[11px] text-center text-[var(--text-secondary)]/75 leading-relaxed">
        For ACU students, faculty, and staff organizational accounts
      </p>
    </div>
  )
}
