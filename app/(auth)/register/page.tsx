import { redirect } from 'next/navigation'
import { isAuthErrorCode } from '@/lib/auth/errors'
import { sanitizeRedirectPath } from '@/lib/auth/redirects'

/**
 * Legacy registration route redirected to `/login`, where new and existing ACU
 * accounts authenticate exclusively via Microsoft Entra ID.
 */
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const query = new URLSearchParams()

  const rawError = typeof params.error === 'string' ? params.error : null
  if (rawError && isAuthErrorCode(rawError)) {
    query.set('error', rawError)
  }

  const rawNext = typeof params.next === 'string' ? params.next : null
  if (rawNext) {
    const safeNext = sanitizeRedirectPath(rawNext, '')
    if (safeNext) {
      query.set('next', safeNext)
    }
  }

  const qs = query.toString()
  redirect(qs ? `/login?${qs}` : '/login')
}
