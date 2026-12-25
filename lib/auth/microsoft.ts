import type { User } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Database, UserAccountStatus, UserRole } from '@/types/database.types'
import type { AuthErrorCode } from './errors'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const STUDENT_EMAIL_REGEX = /^(\d{8})\.[a-zA-Z]+@acu\.edu\.eg$/i

/**
 * Consumer / personal email domains that must never be provisioned as new
 * ACU organizational accounts (blocks external consumer accounts or B2B guests).
 */
const DISALLOWED_CONSUMER_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'ymail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'mail.com',
])

export interface ValidatedMicrosoftIdentity {
  email: string
  fullName: string | null
  avatarUrl: string | null
  tenantId: string
  azureSubject: string
  studentIdCandidate: string | null
}

export type MicrosoftValidationResult =
  | { ok: true; identity: ValidatedMicrosoftIdentity }
  | { ok: false; errorCode: AuthErrorCode; diagnostic: string }

export interface ProfileSnapshot {
  id: string
  email: string
  full_name: string | null
  avatar_url: string | null
  role: UserRole
  account_status: UserAccountStatus | null
  student_id: string | null
  level_id: string | null
  academic_year: number | null
  department: string | null
  semester: number | null
  created_at: string
}

export type ProfileReconciliationResult =
  | {
      outcome: 'verified'
      profile: ProfileSnapshot
      isNewAccount: boolean
      classification: 'existing' | 'student_auto_classified'
    }
  | {
      outcome: 'pending_verification'
      profile: ProfileSnapshot
      isNewAccount: boolean
      classification: 'existing_unverified' | 'pending_classification'
    }
  | {
      outcome: 'suspended'
      profile: ProfileSnapshot
    }
  | {
      outcome: 'error'
      errorCode: AuthErrorCode
      diagnostic: string
    }

function normalizeIssuer(iss: unknown): string | null {
  if (typeof iss !== 'string') return null
  return iss.trim().replace(/\/+$/, '').toLowerCase()
}

function getStringClaim(obj: Record<string, unknown>, key: string): string | null {
  const val = obj[key]
  return typeof val === 'string' && val.trim() ? val.trim() : null
}

/**
 * Reads and validates the server-only ACU Microsoft Entra Tenant ID.
 * Fails closed when missing or malformed.
 */
export function getConfiguredAzureTenantId(): string | null {
  const raw = process.env.AZURE_TENANT_ID?.trim().replace(/^["']|["']$/g, '')
  if (!raw || !UUID_REGEX.test(raw)) {
    return null
  }
  return raw.toLowerCase()
}

export function isConsumerEmailDomain(email: string): boolean {
  const atIdx = email.lastIndexOf('@')
  if (atIdx < 0) return true
  const domain = email.slice(atIdx + 1).toLowerCase().trim()
  return DISALLOWED_CONSUMER_DOMAINS.has(domain)
}

export function extractAcuStudentId(email: string): string | null {
  const match = email.trim().match(STUDENT_EMAIL_REGEX)
  return match ? match[1] : null
}

/**
 * Validates that a Supabase-authenticated user holds a verified Microsoft Entra
 * identity belonging strictly to the configured ACU tenant.
 *
 * Uses `user.identities` (populated by Supabase Auth from the verified Entra ID token)
 * rather than client-supplied or user-editable profile metadata.
 */
export function validateMicrosoftIdentity(
  user: User,
  configuredTenantId: string | null
): MicrosoftValidationResult {
  if (!configuredTenantId) {
    return {
      ok: false,
      errorCode: 'provider_disabled',
      diagnostic: 'Server AZURE_TENANT_ID environment variable is missing or malformed.',
    }
  }

  const azureIdentity = user.identities?.find((identity) => identity.provider === 'azure')
  if (!azureIdentity) {
    return {
      ok: false,
      errorCode: 'oauth_failed',
      diagnostic: 'Authenticated user has no verified azure provider identity.',
    }
  }

  const identityData = (azureIdentity.identity_data ?? {}) as Record<string, unknown>
  const customClaims = (
    identityData.custom_claims && typeof identityData.custom_claims === 'object'
      ? identityData.custom_claims
      : {}
  ) as Record<string, unknown>

  // 1. Validate Microsoft Entra Tenant ID (`tid`) and OIDC Issuer (`iss`)
  const claimTid = (
    getStringClaim(customClaims, 'tid') ?? getStringClaim(identityData, 'tid')
  )?.toLowerCase()
  const claimIss = normalizeIssuer(identityData.iss)
  const expectedIssuer = `https://login.microsoftonline.com/${configuredTenantId}/v2.0`

  if (!claimTid && !claimIss) {
    return {
      ok: false,
      errorCode: 'invalid_tenant',
      diagnostic: 'Missing both tid and iss claims in Azure identity_data.',
    }
  }

  if (claimTid && claimTid !== configuredTenantId) {
    return {
      ok: false,
      errorCode: 'invalid_tenant',
      diagnostic: `Azure tid claim mismatch (${claimTid}).`,
    }
  }

  if (claimIss && claimIss !== expectedIssuer) {
    return {
      ok: false,
      errorCode: 'invalid_tenant',
      diagnostic: `Azure iss claim mismatch (${claimIss}).`,
    }
  }

  // 2. Reject B2B external guest accounts (`acct = 1`) if Microsoft emits the optional `acct` claim
  const acctClaim = customClaims.acct ?? identityData.acct
  if (acctClaim === 1 || acctClaim === '1') {
    return {
      ok: false,
      errorCode: 'unauthorized_org',
      diagnostic: 'Rejected Entra B2B guest account (acct=1).',
    }
  }

  // 3. Require verified institutional email claim
  const rawEmail = getStringClaim(identityData, 'email') ?? user.email?.trim() ?? null
  if (!rawEmail || !EMAIL_REGEX.test(rawEmail)) {
    return {
      ok: false,
      errorCode: 'missing_email',
      diagnostic: 'Microsoft identity did not supply a valid email claim.',
    }
  }

  const normalizedEmail = rawEmail.toLowerCase()

  if (!user.email_confirmed_at) {
    return {
      ok: false,
      errorCode: 'unverified_email',
      diagnostic: 'Supabase auth user email_confirmed_at is not set.',
    }
  }

  if (identityData.email_verified === false) {
    return {
      ok: false,
      errorCode: 'unverified_email',
      diagnostic: 'Azure identity_data reports email_verified=false.',
    }
  }

  const xmsEdov = customClaims.xms_edov ?? identityData.xms_edov
  if (xmsEdov !== undefined && xmsEdov !== null) {
    const isVerifiedEdov = xmsEdov === true || xmsEdov === 'true' || xmsEdov === '1' || xmsEdov === 1
    if (!isVerifiedEdov) {
      return {
        ok: false,
        errorCode: 'unverified_email',
        diagnostic: 'Azure xms_edov claim indicates unverified email domain.',
      }
    }
  }

  // 4. Reject personal/consumer email domains
  if (isConsumerEmailDomain(normalizedEmail)) {
    return {
      ok: false,
      errorCode: 'unauthorized_org',
      diagnostic: `Rejected consumer email domain for email ${normalizedEmail.split('@')[1]}.`,
    }
  }

  const rawName =
    getStringClaim(identityData, 'full_name') ??
    getStringClaim(identityData, 'name') ??
    null

  const rawAvatar =
    getStringClaim(identityData, 'avatar_url') ??
    getStringClaim(identityData, 'picture') ??
    null

  let safeAvatarUrl: string | null = null
  if (rawAvatar) {
    try {
      const parsed = new URL(rawAvatar)
      // Never persist authenticated Graph API endpoints as <img> URLs (they return 401 without Bearer token)
      if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() !== 'graph.microsoft.com') {
        safeAvatarUrl = parsed.toString()
      }
    } catch {
      safeAvatarUrl = null
    }
  }

  const safeFullName = rawName ? rawName.slice(0, 120) : null
  const azureSubject = getStringClaim(identityData, 'sub') ?? azureIdentity.id

  return {
    ok: true,
    identity: {
      email: normalizedEmail,
      fullName: safeFullName,
      avatarUrl: safeAvatarUrl,
      tenantId: configuredTenantId,
      azureSubject,
      studentIdCandidate: extractAcuStudentId(normalizedEmail),
    },
  }
}

const PROFILE_SELECT_COLUMNS =
  'id, email, full_name, avatar_url, role, account_status, student_id, level_id, academic_year, department, semester, created_at' as const

const MAX_DATA_URL_IMAGE_BYTES = 256 * 1024

function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }
  // GIF: GIF87a / GIF89a
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return 'image/gif'
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }
  // BMP: BM (legacy AD/Entra thumbnailPhoto fallback)
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp'
  }

  return null
}

type GraphPhotoFetchResult =
  | { status: 'found'; dataUrl: string; source: string }
  | { status: 'not_found'; errorCode?: string }
  | { status: 'unauthorized' }
  | { status: 'error'; errorCode?: string }

async function readGraphErrorCode(res: Response): Promise<string | undefined> {
  try {
    const contentType = res.headers.get('content-type') || ''
    if (!contentType.includes('json')) return undefined
    const body = (await res.json()) as { error?: { code?: unknown } }
    return typeof body?.error?.code === 'string' ? body.error.code : undefined
  } catch {
    return undefined
  }
}

async function tryFetchGraphPhotoEndpoint(
  endpoint: string,
  token: string
): Promise<GraphPhotoFetchResult> {
  try {
    const res = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(4000),
    })

    if (res.status === 401 || res.status === 403) {
      return { status: 'unauthorized' }
    }
    if (res.status === 404) {
      const errorCode = await readGraphErrorCode(res)
      return { status: 'not_found', errorCode }
    }
    if (!res.ok) {
      const errorCode = await readGraphErrorCode(res)
      return { status: 'error', errorCode }
    }

    const contentLenHeader = res.headers.get('content-length')
    const declaredLength = contentLenHeader ? Number(contentLenHeader) : 0
    if (declaredLength > MAX_DATA_URL_IMAGE_BYTES) {
      return { status: 'error', errorCode: 'payload_too_large' }
    }

    const arrayBuf = await res.arrayBuffer()
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_DATA_URL_IMAGE_BYTES) {
      return { status: 'error', errorCode: 'payload_too_large' }
    }

    const bytes = new Uint8Array(arrayBuf)
    const mime = detectImageMime(bytes)
    if (!mime) {
      return { status: 'error', errorCode: 'unsupported_image_format' }
    }

    return {
      status: 'found',
      dataUrl: `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`,
      source: endpoint.includes('/beta/') ? 'beta' : 'v1.0',
    }
  } catch {
    return { status: 'error', errorCode: 'network_or_timeout' }
  }
}

async function fetchGraphVersionPhoto(
  version: 'v1.0' | 'beta',
  token: string
): Promise<GraphPhotoFetchResult> {
  const base = `https://graph.microsoft.com/${version}/me`

  // Fast path: 96x96 thumbnail (tiny JPEG, ~3-15 KB)
  const primary = await tryFetchGraphPhotoEndpoint(`${base}/photos/96x96/$value`, token)
  if (primary.status === 'found' || primary.status === 'unauthorized') {
    return primary
  }

  // Fallback to default photo endpoint
  const fallback = await tryFetchGraphPhotoEndpoint(`${base}/photo/$value`, token)
  if (fallback.status === 'found' || fallback.status === 'unauthorized') {
    return fallback
  }

  // Try standard thumbnail buckets if default raw photo was oversized or unavailable at 96x96
  let hadError = primary.status === 'error' || fallback.status === 'error'
  let lastErrorCode = fallback.errorCode ?? primary.errorCode

  for (const size of ['120x120', '240x240', '64x64', '48x48']) {
    const sized = await tryFetchGraphPhotoEndpoint(`${base}/photos/${size}/$value`, token)
    if (sized.status === 'found' || sized.status === 'unauthorized') {
      return sized
    }
    if (sized.status === 'error') {
      hadError = true
      if (sized.errorCode) lastErrorCode = sized.errorCode
    }
  }

  if (fallback.status === 'not_found' && primary.status === 'not_found' && !hadError) {
    return { status: 'not_found', errorCode: lastErrorCode }
  }

  return hadError
    ? { status: 'error', errorCode: lastErrorCode }
    : { status: 'not_found', errorCode: lastErrorCode }
}

async function fetchMicrosoftGraphPhotoDataUrl(token: string): Promise<GraphPhotoFetchResult> {
  // 1. Microsoft Teams / Entra ID first (`beta` checks Entra ID & Teams/Exchange store)
  const betaResult = await fetchGraphVersionPhoto('beta', token)
  if (betaResult.status === 'found' || betaResult.status === 'unauthorized') {
    if (betaResult.status === 'unauthorized') {
      console.warn('[MicrosoftSync] Graph /beta photo lookup returned 401/403 unauthorized.')
    }
    return betaResult
  }

  // 2. Outlook / Exchange Online fallback (`v1.0`)
  const v1Result = await fetchGraphVersionPhoto('v1.0', token)
  if (v1Result.status === 'found' || v1Result.status === 'unauthorized') {
    if (v1Result.status === 'unauthorized') {
      console.warn(
        `[MicrosoftSync] Graph /v1.0 photo lookup returned 401/403 unauthorized (beta=${betaResult.status}:${betaResult.errorCode ?? 'none'}).`
      )
    }
    return v1Result
  }

  // Only report `not_found` (leaving empty / clearing stale avatar) when BOTH beta and v1.0 confirm no photo
  if (betaResult.status === 'not_found' && v1Result.status === 'not_found') {
    console.info(
      `[MicrosoftSync] No photo found on Teams/Entra (/beta=${betaResult.errorCode ?? '404'}) or Outlook (/v1.0=${v1Result.errorCode ?? '404'}).`
    )
    return { status: 'not_found', errorCode: v1Result.errorCode ?? betaResult.errorCode }
  }

  console.warn(
    `[MicrosoftSync] Graph photo fallback ended in error (beta=${betaResult.status}:${betaResult.errorCode ?? 'none'}, v1=${v1Result.status}:${v1Result.errorCode ?? 'none'}).`
  )
  return { status: 'error', errorCode: v1Result.errorCode ?? betaResult.errorCode }
}

export interface SyncMicrosoftProfileMediaResult {
  fullName: string | null
  avatarUrl: string | null
  updated: boolean
  tokenExpired: boolean
}

/**
 * Synchronizes the user's Microsoft display name (via Microsoft Graph `/v1.0/me`
 * or OIDC `id_token`) and compact profile photo thumbnail (from Microsoft Graph
 * `/v1.0/me/photos/96x96/$value` / `/v1.0/me/photo/$value`) onto `public.profiles`
 * as a compact `data:` URL — without uploading files to Supabase Storage.
 *
 * When Microsoft Graph authoritatively reports no photo (HTTP 404), clears `avatar_url`
 * to `null` so the UI reverts to the default initial-letter avatar.
 */
export async function syncMicrosoftProfileMedia(params: {
  userId: string
  providerToken: string | null | undefined
  fallbackName: string | null
  oidcAvatarUrl?: string | null
  currentProfile: ProfileSnapshot
  adminClient?: ReturnType<typeof createAdminClient>
}): Promise<SyncMicrosoftProfileMediaResult> {
  const adminClient = params.adminClient ?? createAdminClient()
  let resolvedName = params.fallbackName ? params.fallbackName.trim().slice(0, 120) : null
  let tokenExpired = false
  let photoResult: GraphPhotoFetchResult = { status: 'error' }

  if (params.providerToken && params.providerToken.trim()) {
    const token = params.providerToken.trim()

    const [meOutcome, fetchedPhoto] = await Promise.all([
      (async () => {
        try {
          const meRes = await fetch(
            'https://graph.microsoft.com/v1.0/me?$select=displayName,givenName,surname',
            {
              headers: { Authorization: `Bearer ${token}` },
              signal: AbortSignal.timeout(3500),
            }
          )
          if (meRes.status === 401 || meRes.status === 403) {
            return { expired: true, name: null as string | null }
          }
          if (meRes.ok) {
            const meJson = (await meRes.json()) as {
              displayName?: unknown
              givenName?: unknown
              surname?: unknown
            }
            const displayName =
              typeof meJson.displayName === 'string' ? meJson.displayName.trim() : ''
            const givenName =
              typeof meJson.givenName === 'string' ? meJson.givenName.trim() : ''
            const surname = typeof meJson.surname === 'string' ? meJson.surname.trim() : ''
            const compositeName = [givenName, surname].filter(Boolean).join(' ').trim()
            const chosenName = displayName || compositeName
            if (chosenName) {
              return { expired: false, name: chosenName.slice(0, 120) }
            }
          }
        } catch {
          // Fall back to ID token full_name if Graph /me fails or times out
        }
        return { expired: false, name: null as string | null }
      })(),
      fetchMicrosoftGraphPhotoDataUrl(token),
    ])

    if (meOutcome.name) {
      resolvedName = meOutcome.name
    }
    photoResult = fetchedPhoto
    if (meOutcome.expired || fetchedPhoto.status === 'unauthorized') {
      tokenExpired = true
    } else if (fetchedPhoto.status === 'error') {
      console.warn(
        `[MicrosoftSync] Graph photo lookup returned non-404 error (${fetchedPhoto.errorCode ?? 'unknown'}) for user ${params.userId}`
      )
    }
  } else {
    console.info(
      `[MicrosoftSync] No provider_token available for user ${params.userId}; synced name from OIDC claims only.`
    )
  }

  // Update only safe presentation fields (`full_name` and Microsoft `avatar_url`), never roles or status
  const updates: Database['public']['Tables']['profiles']['Update'] = {}
  if (resolvedName && resolvedName !== params.currentProfile.full_name) {
    updates.full_name = resolvedName
  }

  let nextAvatarUrl: string | null | undefined = undefined
  if (photoResult.status === 'found') {
    nextAvatarUrl = photoResult.dataUrl
  } else if (photoResult.status === 'not_found') {
    nextAvatarUrl = params.oidcAvatarUrl ?? null
  } else if (params.oidcAvatarUrl) {
    nextAvatarUrl = params.oidcAvatarUrl
  }

  if (nextAvatarUrl !== undefined && nextAvatarUrl !== params.currentProfile.avatar_url) {
    updates.avatar_url = nextAvatarUrl
  }

  let updated = false
  if (Object.keys(updates).length > 0) {
    try {
      const { error: updateErr } = await adminClient
        .from('profiles')
        .update(updates)
        .eq('id', params.userId)
      if (!updateErr) {
        updated = true
      } else {
        console.warn(
          `[MicrosoftSync] Failed to update profile media for user ${params.userId} [${updateErr.code ?? 'unknown'}]: ${updateErr.message}`
        )
      }
    } catch (err: unknown) {
      console.warn(
        `[MicrosoftSync] Exception updating profile media for user ${params.userId}:`,
        err instanceof Error ? err.message : 'unknown'
      )
    }
  }

  return {
    fullName: resolvedName ?? params.currentProfile.full_name,
    avatarUrl:
      nextAvatarUrl !== undefined ? nextAvatarUrl : params.currentProfile.avatar_url,
    updated,
    tokenExpired,
  }
}

/**
 * Reconciles an authenticated ACU Microsoft identity with `public.profiles`.
 *
 * Security invariants:
 * - Existing accounts preserve their role, status, and academic metadata untouched.
 * - Duplicate profiles (email or student_id belonging to another user ID) are rejected.
 * - Unclassified ACU accounts (doctors/TAs/staff/unlisted batches) default to
 *   `role = 'student'` and `account_status = 'unverified'` (restricted pending review).
 * - Never grants `admin` or `teacher` automatically from OAuth metadata.
 */
export async function reconcileMicrosoftProfile(
  user: User,
  identity: ValidatedMicrosoftIdentity,
  adminClient = createAdminClient()
): Promise<ProfileReconciliationResult> {
  const { data: existingById, error: byIdError } = await adminClient
    .from('profiles')
    .select(PROFILE_SELECT_COLUMNS)
    .eq('id', user.id)
    .maybeSingle()

  if (byIdError) {
    return {
      outcome: 'error',
      errorCode: 'profile_provisioning_failed',
      diagnostic: `Failed to query profile by user ID [${byIdError.code ?? 'unknown'}]: ${byIdError.message}`,
    }
  }

  const now = Date.now()
  const userCreatedAtMs = Date.parse(user.created_at)
  const isRecentlyCreatedUser = Number.isFinite(userCreatedAtMs) && now - userCreatedAtMs < 60_000
  const hasNonAzureIdentity = (user.identities ?? []).some((i) => i.provider !== 'azure')
  const profileCreatedAtMs = existingById ? Date.parse(existingById.created_at) : NaN
  const isPreExistingProfile =
    !!existingById &&
    (hasNonAzureIdentity ||
      !isRecentlyCreatedUser ||
      (Number.isFinite(profileCreatedAtMs) && now - profileCreatedAtMs >= 60_000))

  // Case A / C / D: Existing CS Lords account (linked by Supabase verified email)
  if (isPreExistingProfile && existingById) {
    if (existingById.account_status === 'suspended') {
      return { outcome: 'suspended', profile: existingById }
    }

    if (existingById.account_status !== 'verified') {
      return {
        outcome: 'pending_verification',
        profile: existingById,
        isNewAccount: false,
        classification: 'existing_unverified',
      }
    }

    return {
      outcome: 'verified',
      profile: existingById,
      isNewAccount: false,
      classification: 'existing',
    }
  }

  // Guard against creating a duplicate profile if another user already owns this email or student_id
  const { data: emailConflict, error: conflictErr } = await adminClient
    .from('profiles')
    .select('id')
    .ilike('email', identity.email)
    .neq('id', user.id)
    .limit(1)
    .maybeSingle()

  if (conflictErr) {
    return {
      outcome: 'error',
      errorCode: 'profile_provisioning_failed',
      diagnostic: `Failed to check email conflicts [${conflictErr.code ?? 'unknown'}]: ${conflictErr.message}`,
    }
  }

  if (emailConflict) {
    return {
      outcome: 'error',
      errorCode: 'account_linking_required',
      diagnostic: 'Email matches a different existing profile record.',
    }
  }

  if (identity.studentIdCandidate) {
    const { data: studentIdConflict, error: sidErr } = await adminClient
      .from('profiles')
      .select('id')
      .eq('student_id', identity.studentIdCandidate)
      .neq('id', user.id)
      .limit(1)
      .maybeSingle()

    if (sidErr) {
      return {
        outcome: 'error',
        errorCode: 'profile_provisioning_failed',
        diagnostic: `Failed to check student_id conflicts [${sidErr.code ?? 'unknown'}]: ${sidErr.message}`,
      }
    }

    if (studentIdConflict) {
      return {
        outcome: 'error',
        errorCode: 'account_linking_required',
        diagnostic: 'Student ID matches a different existing profile record.',
      }
    }
  }

  // Classify against existing `academic_rules` (first 5 digits of 8-digit CS student ID)
  let matchedRule: {
    prefix: string
    level_id: string | null
    academic_year: number | null
    semester: number | null
    department: string | null
  } | null = null

  if (identity.studentIdCandidate) {
    const prefix = identity.studentIdCandidate.substring(0, 5)
    const { data: rule } = await adminClient
      .from('academic_rules')
      .select('prefix, level_id, academic_year, semester, department')
      .eq('prefix', prefix)
      .eq('is_enabled', true)
      .maybeSingle()

    if (rule) {
      matchedRule = rule
    }
  }

  const isClassifiedStudent = Boolean(identity.studentIdCandidate && matchedRule)

  // If a Postgres trigger (`handle_user_verification` / `handle_new_user`) already inserted
  // the row during `exchangeCodeForSession`, reconcile safely without elevating privileges.
  if (existingById) {
    if (existingById.account_status === 'suspended') {
      return { outcome: 'suspended', profile: existingById }
    }

    if (!isClassifiedStudent) {
      // Unclassified ACU accounts (e.g. faculty, TAs, staff, unlisted batches) MUST remain
      // restricted (`unverified`) even if a generic auth trigger marked confirmed emails verified.
      if (existingById.account_status !== 'unverified' || existingById.role !== 'student') {
        const { data: restrictedProfile, error: restrictErr } = await adminClient
          .from('profiles')
          .update({
            role: 'student',
            account_status: 'unverified',
          })
          .eq('id', user.id)
          .select(PROFILE_SELECT_COLUMNS)
          .single()

        if (restrictErr || !restrictedProfile) {
          return {
            outcome: 'error',
            errorCode: 'profile_provisioning_failed',
            diagnostic: `Failed to enforce pending status on unclassified profile: ${restrictErr?.message ?? 'unknown'}`,
          }
        }

        return {
          outcome: 'pending_verification',
          profile: restrictedProfile,
          isNewAccount: true,
          classification: 'pending_classification',
        }
      }

      return {
        outcome: 'pending_verification',
        profile: existingById,
        isNewAccount: true,
        classification: 'pending_classification',
      }
    }

    // Trigger-created classified student profile: ensure academic fields are hydrated if missing
    const needsHydration =
      !existingById.student_id ||
      !existingById.level_id ||
      !existingById.academic_year ||
      existingById.account_status !== 'verified'

    let finalProfile = existingById
    if (needsHydration && matchedRule) {
      const { data: updatedProfile, error: updateErr } = await adminClient
        .from('profiles')
        .update({
          student_id: existingById.student_id ?? identity.studentIdCandidate,
          level_id: existingById.level_id ?? matchedRule.level_id,
          academic_year: existingById.academic_year ?? matchedRule.academic_year,
          semester: existingById.semester ?? matchedRule.semester ?? 1,
          department: existingById.department ?? matchedRule.department ?? 'Computer Science',
          full_name: existingById.full_name ?? identity.fullName,
          account_status: 'verified',
        })
        .eq('id', user.id)
        .select(PROFILE_SELECT_COLUMNS)
        .single()

      if (updateErr || !updatedProfile) {
        return {
          outcome: 'error',
          errorCode: 'profile_provisioning_failed',
          diagnostic: `Failed to hydrate classified student profile: ${updateErr?.message ?? 'unknown'}`,
        }
      }
      finalProfile = updatedProfile
    }

    return {
      outcome: 'verified',
      profile: finalProfile,
      isNewAccount: true,
      classification: 'student_auto_classified',
    }
  }

  // No trigger created a profile row yet — insert safely on the server
  const fallbackName = identity.fullName ?? identity.email.split('@')[0]
  const insertPayload: Database['public']['Tables']['profiles']['Insert'] =
    isClassifiedStudent && matchedRule
      ? {
          id: user.id,
          email: identity.email,
          full_name: fallbackName,
          role: 'student',
          account_status: 'verified',
          student_id: identity.studentIdCandidate,
          level_id: matchedRule.level_id,
          academic_year: matchedRule.academic_year,
          semester: matchedRule.semester ?? 1,
          department: matchedRule.department ?? 'Computer Science',
        }
      : {
          id: user.id,
          email: identity.email,
          full_name: fallbackName,
          role: 'student',
          account_status: 'unverified',
          student_id: identity.studentIdCandidate,
          level_id: null,
          academic_year: null,
          semester: null,
          department: null,
        }

  const { data: createdProfile, error: insertErr } = await adminClient
    .from('profiles')
    .insert(insertPayload)
    .select(PROFILE_SELECT_COLUMNS)
    .single()

  if (insertErr || !createdProfile) {
    // Handle concurrent trigger/race insert on the same auth user UUID (`23505`)
    if (insertErr?.code === '23505') {
      const { data: racedProfile } = await adminClient
        .from('profiles')
        .select(PROFILE_SELECT_COLUMNS)
        .eq('id', user.id)
        .maybeSingle()

      if (racedProfile) {
        if (racedProfile.account_status === 'suspended') {
          return { outcome: 'suspended', profile: racedProfile }
        }
        if (!isClassifiedStudent) {
          if (racedProfile.account_status !== 'unverified' || racedProfile.role !== 'student') {
            await adminClient
              .from('profiles')
              .update({ role: 'student', account_status: 'unverified' })
              .eq('id', user.id)
          }
          return {
            outcome: 'pending_verification',
            profile: { ...racedProfile, role: 'student', account_status: 'unverified' },
            isNewAccount: true,
            classification: 'pending_classification',
          }
        }
        if (racedProfile.account_status !== 'verified') {
          return {
            outcome: 'pending_verification',
            profile: racedProfile,
            isNewAccount: true,
            classification: 'pending_classification',
          }
        }
        return {
          outcome: 'verified',
          profile: racedProfile,
          isNewAccount: true,
          classification: 'student_auto_classified',
        }
      }
    }

    const errCode = insertErr?.code ?? 'unknown'
    const errDetails = insertErr?.details ? ` (${insertErr.details})` : ''
    return {
      outcome: 'error',
      errorCode: 'profile_provisioning_failed',
      diagnostic: `Failed to insert profile [${errCode}]: ${insertErr?.message ?? 'unknown'}${errDetails}`,
    }
  }

  if (isClassifiedStudent) {
    return {
      outcome: 'verified',
      profile: createdProfile,
      isNewAccount: true,
      classification: 'student_auto_classified',
    }
  }

  return {
    outcome: 'pending_verification',
    profile: createdProfile,
    isNewAccount: true,
    classification: 'pending_classification',
  }
}
