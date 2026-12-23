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
      className="mb-6 p-3.5 rounded-lg bg-red-500/10 border border-red-500/40 text-red-300 text-xs font-medium text-center space-y-1.5"
    >
      <p>{msg.en}</p>
      <p dir="rtl" className="text-[11px] text-red-200/90 leading-relaxed">
        {msg.ar}
      </p>
    </div>
  )
}

export default function RegisterPage() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const [error, setError] = useState<string | null>(null)
  const [oauthError, setOauthError] = useState<BilingualAuthMessage | null>(null)
  const [dismissedQueryError, setDismissedQueryError] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setOauthError(null)
    setDismissedQueryError(true)
    setFieldErrors({})
    setSuccessMsg(null)
    setIsLoading(true)

    const emailPattern = /^\d{8}\.[a-zA-Z]+@acu\.edu\.eg$/
    if (!emailPattern.test(email.toLowerCase().trim())) {
      setFieldErrors({ email: 'الايميل مرفوض. الشكل الصحيح: 12345678.name@acu.edu.eg' })
      setIsLoading(false)
      return
    }

    const studentIdMatch = email.toLowerCase().trim().match(/^(\d{8})/)
    if (studentIdMatch) {
      const studentId = studentIdMatch[1]
      const prefix = studentId.substring(0, 5)

      const { data: ruleData } = await supabase
        .from('academic_rules')
        .select('id')
        .eq('prefix', prefix)
        .maybeSingle()

      if (!ruleData) {
        if (prefix.startsWith('42')) {
          setFieldErrors({ email: 'التسجيل غير متاح لهذا الآي دي حالياً. الدفعة غير مسجلة في النظام.' })
        } else {
          setFieldErrors({ email: 'أنت لست طالباً في كلية الحاسبات والمعلومات. التسجيل مقتصر على طلاب الكلية فقط.' })
        }
        setIsLoading(false)
        return
      }
    }

    if (password.length < 6) {
      setFieldErrors({ password: 'Password must be at least 6 characters long.' })
      setIsLoading(false)
      return
    }

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            role: 'student',
          },
        },
      })

      if (signUpError) {
        setError(signUpError.message)
        setIsLoading(false)
        return
      }

      if (data.session) {
        router.push('/home')
        router.refresh()
      } else {
        setIsLoading(false)
        setSuccessMsg('Please check your (Outlook Mail App) to verify your account. Redirecting to login...')
        setTimeout(() => {
          router.push('/login')
        }, 3000)
      }
    } catch {
      setError('An unexpected error occurred.')
      setIsLoading(false)
    }
  }

  return (
    <div suppressHydrationWarning className="lms-card p-8 shadow-[0_0_30px_rgba(46,111,217,0.2)]">
      <div className="text-center mb-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.png"
          alt="Cs Lords Logo"
          className="w-16 h-16 mx-auto object-contain drop-shadow-[0_0_15px_rgba(30,144,255,0.6)] mb-3"
        />
        <h1 className="text-2xl font-extrabold text-white tracking-wide">
          Join <span className="glow-heading">Cs Lords</span>
        </h1>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-400 text-xs font-medium text-center"
        >
          {error}
        </div>
      )}

      {oauthError ? (
        <div
          role="alert"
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

      {successMsg && (
        <div
          role="status"
          className="mb-6 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 text-xs font-medium text-center"
        >
          {successMsg}
        </div>
      )}

      <form suppressHydrationWarning onSubmit={handleRegister} className="space-y-5">
        <Input
          label="Full Name"
          type="text"
          required
          placeholder="Mix"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />

        <Input
          label="Email Address (@acu.edu.eg)"
          type="email"
          required
          placeholder="id.name@acu.edu.eg"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
        />

        <Input
          label="Password"
          type="password"
          required
          placeholder="At least 6 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
        />

        <Button type="submit" isLoading={isLoading} className="w-full">
          Create Account <ArrowRight className="w-4 h-4" />
        </Button>
      </form>

      <div suppressHydrationWarning className="mt-5">
        <MicrosoftAuthButton
          source="register"
          disabled={isLoading}
          onStart={() => {
            setError(null)
            setFieldErrors({})
            setSuccessMsg(null)
            setDismissedQueryError(true)
          }}
          onError={(msg) => setOauthError(msg)}
        />
      </div>

      <div suppressHydrationWarning className="mt-6 text-center border-t border-slate-700/60 pt-6">
        <p suppressHydrationWarning className="text-xs text-[var(--text-secondary)]">
          Already registered?{' '}
          <Link
            suppressHydrationWarning
            href="/login"
            className="text-[var(--blue-glow)] font-semibold hover:underline"
          >
            Sign in here
          </Link>
        </p>
      </div>
    </div>
  )
}
