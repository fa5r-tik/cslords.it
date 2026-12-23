'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/auth/requireAdmin'
import { logAuditEvent } from '@/lib/audit/auditLogger'
import type { UserAccountStatus, UserRole } from '@/types/database.types'

/**
 * Updates the role of a target user.
 * SECURITY: Server-side only. Requires verified admin role on the calling user.
 * The caller is identified by their session cookie — not any client-supplied value.
 */
export async function updateUserRoleAction(targetUserId: string, newRole: UserRole) {
  try {
    // 1. Verify caller is verified admin (throws if not authenticated, unverified, suspended, or not admin)
    const { userId: callerUserId } = await requireAdmin()

    // 2. Prevent self-promotion or self-demotion via this action
    if (callerUserId === targetUserId) {
      return {
        success: false,
        error: 'Forbidden: Administrators cannot change their own role through this interface.',
      }
    }

    // 3. Validate the new role is a known safe value
    const allowedRoles: UserRole[] = ['student', 'teacher', 'admin']
    if (!allowedRoles.includes(newRole)) {
      return {
        success: false,
        error: `Forbidden: Invalid role value "${newRole}".`,
      }
    }

    // 4. Perform the update using the admin client (bypasses RLS intentionally)
    const adminClient = createAdminClient()
    const { data: existingTarget } = await adminClient
      .from('profiles')
      .select('role, email')
      .eq('id', targetUserId)
      .maybeSingle()

    const { error } = await adminClient
      .from('profiles')
      .update({ role: newRole })
      .eq('id', targetUserId)

    if (error) {
      return { success: false, error: error.message }
    }

    await logAuditEvent({
      tableName: 'profiles',
      operation: 'UPDATE',
      userId: callerUserId,
      userEmail: existingTarget?.email ?? undefined,
      endpoint: '/admin/users',
      oldValues: { targetUserId, role: existingTarget?.role ?? null },
      newValues: { targetUserId, role: newRole },
      status: 'success',
      severity: newRole === 'admin' ? 'warning' : 'info',
    })

    return { success: true }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unauthorized: Admin access required.'
    return {
      success: false,
      error: message,
    }
  }
}

/**
 * Updates the account_status of a target user (e.g., verify pending ACU staff or suspend/reactivate).
 * SECURITY: Server-side only. Requires verified admin role on the calling user.
 */
export async function updateUserAccountStatusAction(
  targetUserId: string,
  newStatus: UserAccountStatus
) {
  try {
    const { userId: callerUserId } = await requireAdmin()

    if (callerUserId === targetUserId) {
      return {
        success: false,
        error: 'Forbidden: Administrators cannot change their own account status through this interface.',
      }
    }

    const allowedStatuses: UserAccountStatus[] = ['unverified', 'verified', 'suspended']
    if (!allowedStatuses.includes(newStatus)) {
      return {
        success: false,
        error: `Forbidden: Invalid account status "${newStatus}".`,
      }
    }

    const adminClient = createAdminClient()
    const { data: existingTarget } = await adminClient
      .from('profiles')
      .select('account_status, email')
      .eq('id', targetUserId)
      .maybeSingle()

    const { error } = await adminClient
      .from('profiles')
      .update({ account_status: newStatus })
      .eq('id', targetUserId)

    if (error) {
      return { success: false, error: error.message }
    }

    await logAuditEvent({
      tableName: 'profiles',
      operation: 'UPDATE',
      userId: callerUserId,
      userEmail: existingTarget?.email ?? undefined,
      endpoint: '/admin/users',
      oldValues: { targetUserId, account_status: existingTarget?.account_status ?? null },
      newValues: { targetUserId, account_status: newStatus },
      status: 'success',
      severity: newStatus === 'suspended' ? 'warning' : 'info',
    })

    return { success: true }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unauthorized: Admin access required.'
    return {
      success: false,
      error: message,
    }
  }
}
