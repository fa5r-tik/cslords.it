/**
 * Redirect and origin validation helpers to prevent open-redirect
 * and X-Forwarded-Host poisoning attacks across OAuth and auth callbacks.
 */

export const OAUTH_NEXT_COOKIE_NAME = 'cslords_oauth_next'
export const OAUTH_SOURCE_COOKIE_NAME = 'cslords_oauth_source'

const DEFAULT_POST_LOGIN_PATH = '/home'
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/
const AUTH_LOOP_PREFIXES = ['/auth/callback', '/login', '/register']

/**
 * Validates and normalizes an internal redirect target.
 * Accepts only safe, relative application paths and rejects external URLs,
 * protocol-relative URLs (`//...`), backslashes, and auth-loop targets.
 */
export function sanitizeRedirectPath(
  rawNext: string | null | undefined,
  fallback: string = DEFAULT_POST_LOGIN_PATH
): string {
  if (!rawNext || typeof rawNext !== 'string') {
    return fallback
  }

  const trimmed = rawNext.trim()
  if (!trimmed) {
    return fallback
  }

  if (CONTROL_CHAR_REGEX.test(trimmed) || trimmed.includes('\\')) {
    return fallback
  }

  // Decode once to catch encoded protocol/slash bypasses such as %2f%2fevil.com
  let decoded = trimmed
  try {
    decoded = decodeURIComponent(trimmed)
  } catch {
    return fallback
  }

  if (CONTROL_CHAR_REGEX.test(decoded) || decoded.includes('\\')) {
    return fallback
  }

  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || decoded.startsWith('//')) {
    return fallback
  }

  // Reject scheme-like prefixes or userinfo tricks such as `/@evil.com`
  if (trimmed.startsWith('/@') || decoded.startsWith('/@')) {
    return fallback
  }

  try {
    const sentinelOrigin = 'https://cslords.invalid'
    const parsed = new URL(trimmed, sentinelOrigin)

    if (parsed.origin !== sentinelOrigin) {
      return fallback
    }

    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) {
      return fallback
    }

    const isLoopTarget = AUTH_LOOP_PREFIXES.some(
      (prefix) => parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`)
    )
    if (isLoopTarget) {
      return fallback
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}

/**
 * Resolves a trusted origin for server-side redirects without blindly trusting
 * arbitrary X-Forwarded-Host headers.
 */
export function resolveSafeOrigin(request: Request): string {
  const requestUrl = new URL(request.url)
  const isDev = process.env.NODE_ENV === 'development'

  if (isDev) {
    return requestUrl.origin
  }

  const allowedHosts = new Set<string>([
    'cslords.it',
    'www.cslords.it',
    requestUrl.host.toLowerCase(),
  ])

  const envOrigins = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  ]

  for (const candidate of envOrigins) {
    if (!candidate) continue
    try {
      allowedHosts.add(new URL(candidate).host.toLowerCase())
    } catch {
      // Ignore malformed env origin strings
    }
  }

  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase()
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()

  if (forwardedHost && allowedHosts.has(forwardedHost)) {
    const protocol = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https'
    return `${protocol}://${forwardedHost}`
  }

  return requestUrl.origin
}
