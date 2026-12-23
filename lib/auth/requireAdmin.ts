import { requireVerifiedUser } from '@/lib/auth/requireVerifiedUser'

/**
 * Server-side admin authorization guard.
 * Verifies authentication, `account_status === 'verified'`, and `role === 'admin'`.
 * Must ONLY be called from Server Actions ('use server') or Route Handlers.
 *
 * Usage:
 *   const { userId } = await requireAdmin()
 */
export async function requireAdmin(): Promise<{ userId: string }> {
  const { userId, role } = await requireVerifiedUser()

  if (role !== 'admin') {
    throw new Error(`Forbidden: Access denied. Required role: admin, your role: ${role}`)
  }

  return { userId }
}
