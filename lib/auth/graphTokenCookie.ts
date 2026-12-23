import crypto from 'node:crypto'

export const MS_GRAPH_TOKEN_COOKIE_NAME = 'cslords_ms_graph_token'
export const MS_GRAPH_TOKEN_MAX_AGE_SECONDS = 3600
const MAX_SEALED_COOKIE_LENGTH = 3800

function deriveEncryptionKey(): Buffer | null {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim().replace(/^["']|["']$/g, '')
  if (!secret || secret.length < 16) {
    return null
  }
  return crypto
    .createHash('sha256')
    .update(`cslords-ms-graph-token-v1:${secret}`)
    .digest()
}

interface SealedGraphTokenPayload {
  uid: string
  tok: string
  exp: number
}

/**
 * Encrypts a Microsoft Graph delegated access token with AES-256-GCM bound to the
 * authenticated Supabase `userId` and a 1-hour expiry window for storage in an HttpOnly cookie.
 */
export function sealGraphToken(
  token: string,
  userId: string,
  nowMs = Date.now()
): string | null {
  const trimmedToken = token.trim()
  if (!trimmedToken || !userId) {
    return null
  }

  const key = deriveEncryptionKey()
  if (!key) {
    return null
  }

  try {
    const payload: SealedGraphTokenPayload = {
      uid: userId,
      tok: trimmedToken,
      exp: nowMs + MS_GRAPH_TOKEN_MAX_AGE_SECONDS * 1000,
    }

    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(payload), 'utf8'),
      cipher.final(),
    ])
    const tag = cipher.getAuthTag()

    const sealed = `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`
    if (sealed.length > MAX_SEALED_COOKIE_LENGTH) {
      return null
    }
    return sealed
  } catch {
    return null
  }
}

/**
 * Decrypts and verifies a sealed Microsoft Graph token cookie for `expectedUserId`.
 * Returns `null` if tampered, malformed, expired, or bound to a different user.
 */
export function unsealGraphToken(
  sealedCookie: string | null | undefined,
  expectedUserId: string,
  nowMs = Date.now()
): string | null {
  if (!sealedCookie || !expectedUserId) {
    return null
  }

  const key = deriveEncryptionKey()
  if (!key) {
    return null
  }

  const parts = sealedCookie.split('.')
  if (parts.length !== 4 || parts[0] !== 'v1') {
    return null
  }

  try {
    const iv = Buffer.from(parts[1], 'base64url')
    const tag = Buffer.from(parts[2], 'base64url')
    const ciphertext = Buffer.from(parts[3], 'base64url')

    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
      return null
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      'utf8'
    )

    const parsed = JSON.parse(plaintext) as Partial<SealedGraphTokenPayload>
    if (
      typeof parsed.uid !== 'string' ||
      parsed.uid !== expectedUserId ||
      typeof parsed.tok !== 'string' ||
      !parsed.tok.trim() ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= nowMs
    ) {
      return null
    }

    return parsed.tok.trim()
  } catch {
    return null
  }
}
