import { createClient } from '@/lib/supabase/server'
import type { UserAccountStatus, UserRole } from '@/types/database.types'

export interface VerifiedSessionContext {
  userId: string
  email: string
  role: UserRole
  accountStatus: UserAccountStatus
}

/**
 * Authoritative server-side session and account status verification.
 * Use in Server Actions and Route Handlers instead of relying solely on middleware.
 */
export async function requireVerifiedUser(): Promise<VerifiedSessionContext> {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new Error('Unauthorized: Not authenticated')
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role, account_status, email')
    .eq('id', user.id)
    .single()

  if (profileError || !profile) {
    throw new Error('Unauthorized: Profile not found')
  }

  if (profile.account_status === 'suspended') {
    throw new Error('Forbidden: Account is suspended')
  }

  if (profile.account_status !== 'verified') {
    throw new Error('Forbidden: Account verification is pending')
  }

  return {
    userId: user.id,
    email: profile.email || user.email || '',
    role: profile.role,
    accountStatus: profile.account_status,
  }
}
