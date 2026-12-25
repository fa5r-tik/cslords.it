import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import type { User } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import type { Database } from '@/types/database.types'
import { createAdminClient } from '@/lib/supabase/admin'
import { logAuditEvent } from '@/lib/audit/auditLogger'
import { mapOAuthCallbackError, type AuthErrorCode } from '@/lib/auth/errors'
import {
  OAUTH_NEXT_COOKIE_NAME,
  OAUTH_SOURCE_COOKIE_NAME,
  resolveSafeOrigin,
  sanitizeRedirectPath,
} from '@/lib/auth/redirects'
import {
  MS_GRAPH_TOKEN_COOKIE_NAME,
  MS_GRAPH_TOKEN_MAX_AGE_SECONDS,
  sealGraphToken,
} from '@/lib/auth/graphTokenCookie'
import {
  getConfiguredAzureTenantId,
  reconcileMicrosoftProfile,
  syncMicrosoftProfileMedia,
  validateMicrosoftIdentity,
} from '@/lib/auth/microsoft'
import { sendWelcomeRegistrationEmail } from '@/lib/email/welcome'

interface PendingCookie {
  name: string
  value: string
  options: CookieOptions
}

function clearOAuthStateCookies(response: NextResponse) {
  response.cookies.delete(OAUTH_NEXT_COOKIE_NAME)
  response.cookies.delete(OAUTH_SOURCE_COOKIE_NAME)
}

function clearSupabaseAuthCookies(
  request: NextRequest,
  pendingCookies: Map<string, PendingCookie>,
  response: NextResponse
) {
  response.cookies.delete(MS_GRAPH_TOKEN_COOKIE_NAME)
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith('sb-')) {
      response.cookies.delete(cookie.name)
    }
  }
  for (const name of pendingCookies.keys()) {
    if (name.startsWith('sb-')) {
      response.cookies.delete(name)
    }
  }
}

function applyPendingCookies(
  pendingCookies: Map<string, PendingCookie>,
  response: NextResponse
) {
  for (const { name, value, options } of pendingCookies.values()) {
    response.cookies.set(name, value, options)
  }
}

function extractIpFromRequest(request: NextRequest): string {
  const forwardedFor = request.headers.get('x-forwarded-for')
  if (forwardedFor) {
    return forwardedFor.split(',')[0].trim()
  }
  return (
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim() ||
    '127.0.0.1'
  )
}

async function cleanupRejectedNewOAuthUser(
  adminClient: ReturnType<typeof createAdminClient>,
  user: User
) {
  // Roll back ONLY brand-new, single-identity Azure users created during this rejected callback.
  // Pre-existing users and accounts with other identities or academic data are never touched.
  const createdMs = Date.parse(user.created_at)
  const isVeryRecent = Number.isFinite(createdMs) && Date.now() - createdMs < 60_000
  const identities = user.identities ?? []
  const isOnlyAzure = identities.length <= 1 && identities.every((i) => i.provider === 'azure')

  if (!isVeryRecent || !isOnlyAzure) {
    return
  }

  try {
    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, role')
      .eq('id', user.id)
      .maybeSingle()

    if (profile && profile.role !== 'student') {
      return
    }

    await adminClient.auth.admin.deleteUser(user.id)
  } catch {
    // Non-fatal: session is already revoked and cookies are cleared
  }
}

function amrIncludesMethod(amr: unknown, methods: string[]): boolean {
  if (!Array.isArray(amr)) return false
  return amr.some((entry) => {
    if (typeof entry === 'string') {
      return methods.includes(entry.toLowerCase())
    }
    if (entry && typeof entry === 'object' && 'method' in entry) {
      const m = (entry as { method?: unknown }).method
      return typeof m === 'string' && methods.includes(m.toLowerCase())
    }
    return false
  })
}

function isInitialOAuthSignIn(user: User): boolean {
  const createdMs = Date.parse(user.created_at)
  const lastSignInMs = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : NaN
  if (
    Number.isFinite(createdMs) &&
    Number.isFinite(lastSignInMs) &&
    lastSignInMs - createdMs > 10_000
  ) {
    return false
  }
  return true
}

/**
 * Supabase Auth Callback Route Handler
 *
 * Handles:
 * 1. Provider OAuth errors / cancellation (`?error=...`)
 * 2. Email OTP / confirmation (`?token_hash=...&type=...`)
 * 3. PKCE OAuth (Microsoft Entra via Azure provider) and PKCE code exchange (`?code=...`)
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const safeOrigin = resolveSafeOrigin(request)
  const clientIp = extractIpFromRequest(request)
  const cookieStore = await cookies()
  const pendingCookies = new Map<string, PendingCookie>()

  const oauthNextCookie = cookieStore.get(OAUTH_NEXT_COOKIE_NAME)?.value
  const errorReturnPath = '/login'

  const rawNext = searchParams.get('next') ?? oauthNextCookie
  const safeNext = sanitizeRedirectPath(rawNext, '/home')

  const oauthError = searchParams.get('error')
  const oauthErrorCode = searchParams.get('error_code')
  const oauthErrorDesc = searchParams.get('error_description')

  const buildRedirect = (path: string, clearAuthCookies = false) => {
    const res = NextResponse.redirect(`${safeOrigin}${path}`)
    applyPendingCookies(pendingCookies, res)
    clearOAuthStateCookies(res)
    if (clearAuthCookies) {
      clearSupabaseAuthCookies(request, pendingCookies, res)
    }
    return res
  }

  const redirectWithError = (errorCode: AuthErrorCode | string, clearAuthCookies = false) =>
    buildRedirect(`${errorReturnPath}?error=${encodeURIComponent(errorCode)}`, clearAuthCookies)

  // --- Flow 0: Provider returned an explicit error or user cancelled ---
  if (oauthError || oauthErrorCode) {
    const mappedCode = mapOAuthCallbackError(oauthError, oauthErrorCode, oauthErrorDesc)
    await logAuditEvent({
      tableName: 'auth.users',
      operation: 'FAILED_LOGIN',
      ipAddress: clientIp,
      endpoint: '/auth/callback',
      status: 'failed',
      errorMessage: `OAuth provider callback returned error (${mappedCode})`,
      severity: mappedCode === 'oauth_cancelled' ? 'info' : 'warning',
    })
    return redirectWithError(mappedCode)
  }

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          const merged = new Map<string, { name: string; value: string }>()
          for (const c of cookieStore.getAll()) {
            merged.set(c.name, { name: c.name, value: c.value })
          }
          for (const [name, c] of pendingCookies.entries()) {
            merged.set(name, { name, value: c.value })
          }
          return Array.from(merged.values())
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            pendingCookies.set(name, { name, value, options })
            try {
              cookieStore.set(name, value, options)
            } catch {
              // Ignored when cookies() cannot be mutated directly
            }
          })
        },
      },
    }
  )

  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as 'signup' | 'email' | 'recovery' | 'invite' | null
  const code = searchParams.get('code')

  // --- Flow 1: token_hash (email confirmation, recovery, magic link) ---
  if (tokenHash && type) {
    const { data: otpData, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    })

    if (error) {
      await logAuditEvent({
        tableName: 'auth.users',
        operation: 'FAILED_LOGIN',
        ipAddress: clientIp,
        endpoint: '/auth/callback',
        status: 'failed',
        errorMessage: `OTP verification failed (${type})`,
        severity: 'warning',
      })
      return buildRedirect(`/login?error=${encodeURIComponent('Verification link expired or invalid')}`)
    }

    if (otpData?.user) {
      const adminClient = createAdminClient()
      const { data: profile } = await adminClient
        .from('profiles')
        .select('account_status')
        .eq('id', otpData.user.id)
        .maybeSingle()

      if (profile?.account_status === 'suspended') {
        await supabase.auth.signOut({ scope: 'local' })
        return buildRedirect('/suspended', true)
      }

      if (type !== 'recovery' && (!profile || profile.account_status !== 'verified')) {
        return buildRedirect('/pending-verification')
      }
    }

    return buildRedirect(safeNext)
  }

  // --- Flow 2: PKCE code exchange (Microsoft OAuth or PKCE auth links) ---
  if (code) {
    const { data: exchangeData, error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code)

    if (exchangeError || !exchangeData?.user) {
      const mappedCode = mapOAuthCallbackError(
        exchangeError?.code,
        exchangeError?.message,
        null
      )
      await logAuditEvent({
        tableName: 'auth.users',
        operation: 'FAILED_LOGIN',
        ipAddress: clientIp,
        endpoint: '/auth/callback',
        status: 'failed',
        errorMessage: `PKCE code exchange failed (${mappedCode})`,
        severity: 'warning',
      })
      return redirectWithError(mappedCode, true)
    }

    const adminClient = createAdminClient()
    const { data: adminUserData, error: adminUserErr } =
      await adminClient.auth.admin.getUserById(exchangeData.user.id)

    const authoritativeUser = adminUserData?.user ?? exchangeData.user
    if (adminUserErr) {
      console.error('[AuthCallback] Admin user lookup failed:', adminUserErr.message)
      await logAuditEvent({
        tableName: 'auth.users',
        operation: 'FAILED_LOGIN',
        userId: exchangeData.user.id,
        ipAddress: clientIp,
        endpoint: '/auth/callback',
        status: 'warning',
        errorMessage: 'Falling back to exchanged user object after admin lookup error',
        severity: 'warning',
      })
    }

    let amr: unknown = undefined
    try {
      const { data: claimsData } = await supabase.auth.getClaims()
      amr = claimsData?.claims?.amr
    } catch {
      amr = undefined
    }

    const hasAzureIdentity = (authoritativeUser.identities ?? []).some(
      (i) => i.provider === 'azure'
    )
    const isOAuthSession =
      amrIncludesMethod(amr, ['oauth']) ||
      (hasAzureIdentity && !amrIncludesMethod(amr, ['otp', 'magiclink', 'recovery']))

    if (isOAuthSession) {
      const configuredTenantId = getConfiguredAzureTenantId()
      const validation = validateMicrosoftIdentity(authoritativeUser, configuredTenantId)

      if (!validation.ok) {
        await supabase.auth.signOut({ scope: 'local' })
        await cleanupRejectedNewOAuthUser(adminClient, authoritativeUser)
        await logAuditEvent({
          tableName: 'auth.users',
          operation: 'FAILED_LOGIN',
          userId: authoritativeUser.id,
          userEmail: authoritativeUser.email ?? undefined,
          ipAddress: clientIp,
          endpoint: '/auth/callback',
          status: 'blocked',
          errorMessage: `Microsoft OAuth rejected: ${validation.diagnostic}`,
          severity: 'warning',
        })
        return redirectWithError(validation.errorCode, true)
      }

      const reconciliation = await reconcileMicrosoftProfile(
        authoritativeUser,
        validation.identity,
        adminClient
      )

      if (reconciliation.outcome === 'suspended') {
        await supabase.auth.signOut({ scope: 'local' })
        await logAuditEvent({
          tableName: 'profiles',
          operation: 'FAILED_LOGIN',
          userId: authoritativeUser.id,
          userEmail: validation.identity.email,
          ipAddress: clientIp,
          endpoint: '/auth/callback',
          status: 'blocked',
          errorMessage: 'Suspended account attempted Microsoft OAuth login',
          severity: 'warning',
        })
        return buildRedirect('/suspended', true)
      }

      if (reconciliation.outcome === 'error') {
        console.error(
          `[AuthCallback] Profile reconciliation failed (${reconciliation.errorCode}):`,
          reconciliation.diagnostic
        )
        await supabase.auth.signOut({ scope: 'local' })
        if (reconciliation.errorCode === 'account_linking_required') {
          await cleanupRejectedNewOAuthUser(adminClient, authoritativeUser)
        }
        await logAuditEvent({
          tableName: 'profiles',
          operation:
            reconciliation.errorCode === 'account_linking_required'
              ? 'SUSPICIOUS_ACTIVITY'
              : 'FAILED_LOGIN',
          userId: authoritativeUser.id,
          userEmail: validation.identity.email,
          ipAddress: clientIp,
          endpoint: '/auth/callback',
          status: 'blocked',
          errorMessage: `Microsoft profile reconciliation failed: ${reconciliation.diagnostic}`,
          severity: 'warning',
        })
        return redirectWithError(reconciliation.errorCode, true)
      }

      if (reconciliation.outcome === 'pending_verification') {
        const syncResult = await syncMicrosoftProfileMedia({
          userId: authoritativeUser.id,
          providerToken: exchangeData.session?.provider_token,
          fallbackName: validation.identity.fullName,
          oidcAvatarUrl: validation.identity.avatarUrl,
          currentProfile: reconciliation.profile,
          adminClient,
        })

        if (exchangeData.session?.provider_token && !syncResult.tokenExpired) {
          const sealed = sealGraphToken(
            exchangeData.session.provider_token,
            authoritativeUser.id
          )
          if (sealed) {
            pendingCookies.set(MS_GRAPH_TOKEN_COOKIE_NAME, {
              name: MS_GRAPH_TOKEN_COOKIE_NAME,
              value: sealed,
              options: {
                httpOnly: true,
                sameSite: 'lax',
                secure: process.env.NODE_ENV === 'production',
                path: '/',
                maxAge: MS_GRAPH_TOKEN_MAX_AGE_SECONDS,
              },
            })
          }
        }

        if (reconciliation.isNewAccount && isInitialOAuthSignIn(authoritativeUser)) {
          await sendWelcomeRegistrationEmail({
            userId: authoritativeUser.id,
            toEmail: validation.identity.email,
            fullName: syncResult.fullName ?? reconciliation.profile.full_name,
            accountStatus: 'unverified',
            studentId: reconciliation.profile.student_id,
            academicYear: reconciliation.profile.academic_year,
            department: reconciliation.profile.department,
            semester: reconciliation.profile.semester,
            siteUrl: safeOrigin,
          })
        }

        await logAuditEvent({
          tableName: 'profiles',
          operation: reconciliation.isNewAccount ? 'INSERT' : 'SELECT',
          userId: authoritativeUser.id,
          userEmail: validation.identity.email,
          ipAddress: clientIp,
          endpoint: '/auth/callback',
          newValues: {
            provider: 'azure',
            classification: reconciliation.classification,
            account_status: 'unverified',
          },
          status: 'warning',
          errorMessage: 'ACU Microsoft account requires classification/verification review',
          severity: 'info',
        })
        return buildRedirect('/pending-verification')
      }

      // Outcome === 'verified'
      const syncResult = await syncMicrosoftProfileMedia({
        userId: authoritativeUser.id,
        providerToken: exchangeData.session?.provider_token,
        fallbackName: validation.identity.fullName,
        oidcAvatarUrl: validation.identity.avatarUrl,
        currentProfile: reconciliation.profile,
        adminClient,
      })

      if (exchangeData.session?.provider_token && !syncResult.tokenExpired) {
        const sealed = sealGraphToken(
          exchangeData.session.provider_token,
          authoritativeUser.id
        )
        if (sealed) {
          pendingCookies.set(MS_GRAPH_TOKEN_COOKIE_NAME, {
            name: MS_GRAPH_TOKEN_COOKIE_NAME,
            value: sealed,
            options: {
              httpOnly: true,
              sameSite: 'lax',
              secure: process.env.NODE_ENV === 'production',
              path: '/',
              maxAge: MS_GRAPH_TOKEN_MAX_AGE_SECONDS,
            },
          })
        }
      }

      if (reconciliation.isNewAccount) {
        try {
          await supabase.rpc('auto_enroll_student', {
            p_student_id: authoritativeUser.id,
          })
        } catch {
          // Non-fatal if already enrolled by database triggers
        }

        if (isInitialOAuthSignIn(authoritativeUser)) {
          await sendWelcomeRegistrationEmail({
            userId: authoritativeUser.id,
            toEmail: validation.identity.email,
            fullName: syncResult.fullName ?? reconciliation.profile.full_name,
            accountStatus: 'verified',
            studentId: reconciliation.profile.student_id,
            academicYear: reconciliation.profile.academic_year,
            department: reconciliation.profile.department,
            semester: reconciliation.profile.semester,
            siteUrl: safeOrigin,
          })
        }

        await logAuditEvent({
          tableName: 'profiles',
          operation: 'INSERT',
          userId: authoritativeUser.id,
          userEmail: validation.identity.email,
          ipAddress: clientIp,
          endpoint: '/auth/callback',
          newValues: {
            provider: 'azure',
            classification: reconciliation.classification,
            role: reconciliation.profile.role,
            account_status: reconciliation.profile.account_status,
          },
          status: 'success',
          severity: 'info',
        })
      }

      return buildRedirect(safeNext)
    }

    // Non-OAuth PKCE exchange (e.g., password recovery or email OTP via code)
    const { data: profile } = await adminClient
      .from('profiles')
      .select('account_status')
      .eq('id', authoritativeUser.id)
      .maybeSingle()

    if (profile?.account_status === 'suspended') {
      await supabase.auth.signOut({ scope: 'local' })
      return buildRedirect('/suspended', true)
    }

    if (!amrIncludesMethod(amr, ['recovery']) && (!profile || profile.account_status !== 'verified')) {
      return buildRedirect('/pending-verification')
    }

    return buildRedirect(safeNext)
  }

  // No recognised parameters
  return redirectWithError('missing_code')
}
