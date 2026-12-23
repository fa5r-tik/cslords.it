'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireVerifiedUser } from '@/lib/auth/requireVerifiedUser'
import { withRateLimit } from '@/lib/rateLimit/serverActionRateLimit'

export interface UpdateOwnProfileInput {
  bio?: string
  avatarUrl?: string
}

export interface UpdateOwnProfileResult {
  success: boolean
  error?: string
  profile?: {
    full_name: string | null
    bio: string | null
    avatar_url: string | null
  }
}

const MAX_BIO_LENGTH = 500
const MAX_AVATAR_URL_LENGTH = 2000

/**
 * Updates only user-editable presentation fields (`bio` and `avatar_url`)
 * for the currently verified session user.
 *
 * `full_name` is strictly managed by Microsoft Entra synchronization and is
 * never accepted or modified through this action.
 */
export async function updateOwnProfileAction(
  input: UpdateOwnProfileInput
): Promise<UpdateOwnProfileResult> {
  try {
    const { userId } = await requireVerifiedUser()

    const rateLimited = await withRateLimit<UpdateOwnProfileResult>(
      async () => {
        const rawBio = typeof input?.bio === 'string' ? input.bio.trim() : ''
        if (rawBio.length > MAX_BIO_LENGTH) {
          return {
            success: false,
            error: `Biography must be ${MAX_BIO_LENGTH} characters or fewer.`,
          }
        }

        const rawAvatarUrl =
          typeof input?.avatarUrl === 'string' ? input.avatarUrl.trim() : ''
        let normalizedAvatarUrl: string | null = null

        if (rawAvatarUrl.length > 0) {
          if (rawAvatarUrl.length > MAX_AVATAR_URL_LENGTH) {
            return {
              success: false,
              error: `Avatar URL must be ${MAX_AVATAR_URL_LENGTH} characters or fewer.`,
            }
          }

          let parsedUrl: URL
          try {
            parsedUrl = new URL(rawAvatarUrl)
          } catch {
            return {
              success: false,
              error: 'Avatar URL must be a valid HTTPS link.',
            }
          }

          if (parsedUrl.protocol !== 'https:') {
            return {
              success: false,
              error: 'Avatar URL must use HTTPS.',
            }
          }

          if (parsedUrl.hostname.toLowerCase() === 'graph.microsoft.com') {
            return {
              success: false,
              error:
                'Authenticated Microsoft Graph photo links cannot be loaded directly in the browser.',
            }
          }

          normalizedAvatarUrl = parsedUrl.toString()
        }

        const supabase = await createClient()
        const { data, error } = await supabase
          .from('profiles')
          .update({
            bio: rawBio,
            avatar_url: normalizedAvatarUrl,
          })
          .eq('id', userId)
          .select('full_name, bio, avatar_url')
          .single()

        if (error || !data) {
          return {
            success: false,
            error: error?.message || 'Failed to update profile.',
          }
        }

        try {
          revalidatePath('/profile')
        } catch {
          // Non-fatal in non-request contexts
        }

        return {
          success: true,
          profile: {
            full_name: data.full_name,
            bio: data.bio,
            avatar_url: data.avatar_url,
          },
        }
      },
      `profile-update:${userId}`,
      20,
      60_000
    )

    if (!rateLimited.success) {
      return {
        success: false,
        error: rateLimited.error || 'Too many profile update requests. Please wait a moment.',
      }
    }

    return (
      rateLimited.data ?? {
        success: false,
        error: 'Failed to update profile.',
      }
    )
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return {
      success: false,
      error: message,
    }
  }
}
