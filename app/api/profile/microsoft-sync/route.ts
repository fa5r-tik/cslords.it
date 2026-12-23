import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  MS_GRAPH_TOKEN_COOKIE_NAME,
  unsealGraphToken,
} from '@/lib/auth/graphTokenCookie'
import { syncMicrosoftProfileMedia } from '@/lib/auth/microsoft'
import { withRateLimit } from '@/lib/rateLimit/serverActionRateLimit'

export const runtime = 'nodejs'

const PROFILE_SYNC_SELECT =
  'id, email, full_name, avatar_url, role, account_status, student_id, level_id, academic_year, department, semester, created_at' as const

function jsonNoStore(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  })
}

/**
 * Synchronizes the signed-in user's Microsoft display name and profile photo
 * from Microsoft Graph using the encrypted HttpOnly `cslords_ms_graph_token` cookie.
 *
 * Updates `public.profiles` automatically whenever the Microsoft photo or name changes
 * (or clears `avatar_url` when removed from Microsoft), with zero Supabase Storage writes.
 */
export async function POST() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return jsonNoStore({ synced: false, reason: 'unauthorized' }, 401)
    }

    const rateLimited = await withRateLimit(
      async () => {
        const adminClient = createAdminClient()
        const { data: profile, error: profileErr } = await adminClient
          .from('profiles')
          .select(PROFILE_SYNC_SELECT)
          .eq('id', user.id)
          .maybeSingle()

        if (profileErr || !profile) {
          return { status: 404, clearCookie: false, body: { synced: false, reason: 'no_profile' } }
        }

        if (profile.account_status === 'suspended') {
          return { status: 403, clearCookie: true, body: { synced: false, reason: 'suspended' } }
        }

        const cookieStore = await cookies()
        const rawCookie = cookieStore.get(MS_GRAPH_TOKEN_COOKIE_NAME)?.value
        const graphToken = unsealGraphToken(rawCookie, user.id)

        if (!graphToken) {
          return {
            status: 200,
            clearCookie: Boolean(rawCookie),
            body: {
              synced: false,
              reason: 'no_token',
              fullName: profile.full_name,
              avatarUrl: profile.avatar_url,
            },
          }
        }

        const syncRes = await syncMicrosoftProfileMedia({
          userId: user.id,
          providerToken: graphToken,
          fallbackName: null,
          oidcAvatarUrl: null,
          currentProfile: profile,
          adminClient,
        })

        if (syncRes.tokenExpired) {
          return {
            status: 200,
            clearCookie: true,
            body: {
              synced: false,
              reason: 'token_expired',
              fullName: syncRes.fullName,
              avatarUrl: syncRes.avatarUrl,
            },
          }
        }

        return {
          status: 200,
          clearCookie: false,
          body: {
            synced: true,
            updated: syncRes.updated,
            fullName: syncRes.fullName,
            avatarUrl: syncRes.avatarUrl,
          },
        }
      },
      `ms-profile-sync:${user.id}`,
      20,
      60_000
    )

    if (!rateLimited.success || !rateLimited.data) {
      return jsonNoStore(
        {
          synced: false,
          reason: 'rate_limited',
        },
        429
      )
    }

    const res = jsonNoStore(rateLimited.data.body, rateLimited.data.status)
    if (rateLimited.data.clearCookie) {
      res.cookies.delete(MS_GRAPH_TOKEN_COOKIE_NAME)
    }
    return res
  } catch {
    return jsonNoStore({ synced: false, reason: 'internal_error' }, 500)
  }
}

export async function DELETE() {
  const res = jsonNoStore({ cleared: true }, 200)
  res.cookies.delete(MS_GRAPH_TOKEN_COOKIE_NAME)
  return res
}
