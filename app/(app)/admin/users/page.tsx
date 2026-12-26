'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { RoleGuard } from '@/components/auth/RoleGuard'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { updateUserAccountStatusAction, updateUserRoleAction } from '../actions'
import type { UserAccountStatus, UserRole } from '@/types/database.types'
import { Users, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react'

interface AdminProfileRow {
  id: string
  email: string
  full_name: string | null
  avatar_url: string | null
  role: UserRole
  account_status: UserAccountStatus | null
  created_at: string
}

export default function UserManagementPage() {
  const [users, setUsers] = useState<AdminProfileRow[]>([])
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const supabase = createClient()

  useEffect(() => {
    let active = true

    async function fetchUsers() {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      const { data } = await supabase
        .from('profiles')
        .select('id, email, full_name, avatar_url, role, account_status, created_at')
        .order('created_at', { ascending: false })

      if (!active) return
      if (user) {
        setCurrentUserId(user.id)
      }
      if (data) {
        setUsers(data as AdminProfileRow[])
      }
      setLoading(false)
    }

    void fetchUsers()
    return () => {
      active = false
    }
  }, [supabase])

  const handleRoleChange = async (targetUserId: string, newRole: UserRole) => {
    setUpdatingId(targetUserId)
    setStatusMsg(null)

    try {
      const res = await updateUserRoleAction(targetUserId, newRole)
      if (res.success) {
        setStatusMsg({ type: 'success', text: 'User role updated successfully!' })
        setUsers((prev) =>
          prev.map((u) => (u.id === targetUserId ? { ...u, role: newRole } : u))
        )
      } else {
        setStatusMsg({ type: 'error', text: res.error || 'Failed to update user role.' })
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update user role.'
      setStatusMsg({ type: 'error', text: message })
    } finally {
      setUpdatingId(null)
    }
  }

  const handleAccountStatusChange = async (
    targetUserId: string,
    newStatus: UserAccountStatus
  ) => {
    setUpdatingId(targetUserId)
    setStatusMsg(null)

    try {
      const res = await updateUserAccountStatusAction(targetUserId, newStatus)
      if (res.success) {
        setStatusMsg({ type: 'success', text: 'Account status updated successfully!' })
        setUsers((prev) =>
          prev.map((u) => (u.id === targetUserId ? { ...u, account_status: newStatus } : u))
        )
      } else {
        setStatusMsg({
          type: 'error',
          text: res.error || 'Failed to update account status.',
        })
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update account status.'
      setStatusMsg({ type: 'error', text: message })
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <RoleGuard allowedRoles={['admin']}>
      <div className="space-y-6 animate-fadeIn">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-amber-400 transition"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Admin Console
        </Link>

        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-wide flex items-center gap-2">
            <Users className="w-8 h-8 text-amber-400" /> User & Role <span className="glow-heading">Management</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Promote registered users to Teachers or Administrators and verify or suspend accounts.
          </p>
        </div>

        {statusMsg && (
          <div
            className={`p-3 rounded-lg border text-xs font-medium flex items-center gap-2 ${
              statusMsg.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
                : 'bg-red-500/10 border-red-500/40 text-red-400'
            }`}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <AlertCircle className="w-4 h-4" />
            )}
            {statusMsg.text}
          </div>
        )}

        {loading ? (
          <Skeleton className="h-96 w-full" />
        ) : (
          <>
            {/* Mobile Cards View */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {users.map((u) => {
                const effectiveStatus = u.account_status ?? 'unverified'
                return (
                  <div key={u.id} className="lms-card p-4 space-y-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {u.avatar_url ? (
                        <img
                          src={u.avatar_url}
                          alt={u.full_name || u.email}
                          className="w-9 h-9 shrink-0 rounded-full object-cover border border-[var(--blue-border)]/40"
                        />
                      ) : (
                        <div className="w-9 h-9 shrink-0 rounded-full bg-[var(--red-action)]/30 border border-[var(--blue-border)]/40 flex items-center justify-center font-bold text-xs text-white">
                          {u.full_name?.charAt(0) || u.email.charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-bold text-white truncate">
                            {u.full_name || 'User'}
                          </p>
                          {u.id === currentUserId && (
                            <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/30 shrink-0">
                              You
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">{u.email}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          u.role === 'admin'
                            ? 'amber'
                            : u.role === 'teacher'
                            ? 'red'
                            : 'blue'
                        }
                      >
                        {u.role}
                      </Badge>
                      <Badge
                        variant={
                          effectiveStatus === 'verified'
                            ? 'green'
                            : effectiveStatus === 'suspended'
                            ? 'red'
                            : 'amber'
                        }
                      >
                        {effectiveStatus}
                      </Badge>
                      <span className="text-[10px] text-slate-400 ml-auto">
                        {new Date(u.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    {u.id !== currentUserId && (
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/70">
                        <select
                          aria-label={`Change role for ${u.full_name || u.email}`}
                          disabled={updatingId === u.id}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                          className="bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-50"
                        >
                          <option value="student">Student</option>
                          <option value="teacher">Teacher</option>
                          <option value="admin">Admin</option>
                        </select>
                        <select
                          aria-label={`Change status for ${u.full_name || u.email}`}
                          disabled={updatingId === u.id}
                          value={effectiveStatus}
                          onChange={(e) =>
                            handleAccountStatusChange(u.id, e.target.value as UserAccountStatus)
                          }
                          className="bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-50"
                        >
                          <option value="verified">Verified</option>
                          <option value="unverified">Unverified</option>
                          <option value="suspended">Suspended</option>
                        </select>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Desktop / Tablet Table View */}
            <div className="hidden md:block lms-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-[var(--bg-primary)]/60 backdrop-blur-md text-amber-400 uppercase font-semibold border-b border-slate-700/60">
                    <tr>
                      <th className="p-4">User</th>
                      <th className="p-4">Email</th>
                      <th className="p-4">Current Role</th>
                      <th className="p-4">Account Status</th>
                      <th className="p-4">Joined Date</th>
                      <th className="p-4 text-right">Change Role</th>
                      <th className="p-4 text-right">Change Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {users.map((u) => {
                      const effectiveStatus = u.account_status ?? 'unverified'
                      return (
                        <tr key={u.id} className="hover:bg-slate-800/40 transition">
                          <td className="p-4 font-semibold text-white">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {u.avatar_url ? (
                                <img
                                  src={u.avatar_url}
                                  alt={u.full_name || u.email}
                                  className="w-7 h-7 shrink-0 rounded-full object-cover border border-[var(--blue-border)]/40"
                                />
                              ) : (
                                <div className="w-7 h-7 shrink-0 rounded-full bg-[var(--red-action)]/30 border border-[var(--blue-border)]/40 flex items-center justify-center font-bold text-xs text-white">
                                  {u.full_name?.charAt(0) || u.email.charAt(0)}
                                </div>
                              )}
                              <span
                                title={u.full_name || 'User'}
                                className="truncate max-w-[200px]"
                              >
                                {u.full_name || 'User'}
                              </span>
                              {u.id === currentUserId && (
                                <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/30">
                                  You
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-4 text-slate-400">{u.email}</td>
                          <td className="p-4 whitespace-nowrap">
                            <Badge
                              variant={
                                u.role === 'admin'
                                  ? 'amber'
                                  : u.role === 'teacher'
                                  ? 'red'
                                  : 'blue'
                              }
                            >
                              {u.role}
                            </Badge>
                          </td>
                          <td className="p-4 whitespace-nowrap">
                            <Badge
                              variant={
                                effectiveStatus === 'verified'
                                  ? 'green'
                                  : effectiveStatus === 'suspended'
                                  ? 'red'
                                  : 'amber'
                              }
                            >
                              {effectiveStatus}
                            </Badge>
                          </td>
                          <td className="p-4 text-slate-400 whitespace-nowrap">
                            {new Date(u.created_at).toLocaleDateString()}
                          </td>
                          <td className="p-4 text-right whitespace-nowrap">
                            {u.id === currentUserId ? (
                              <span className="text-[11px] text-slate-500 italic">
                                (Current User)
                              </span>
                            ) : (
                              <select
                                disabled={updatingId === u.id}
                                value={u.role}
                                onChange={(e) =>
                                  handleRoleChange(u.id, e.target.value as UserRole)
                                }
                                className="bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-50"
                              >
                                <option value="student">Student</option>
                                <option value="teacher">Teacher</option>
                                <option value="admin">Admin</option>
                              </select>
                            )}
                          </td>
                          <td className="p-4 text-right whitespace-nowrap">
                            {u.id === currentUserId ? (
                              <span className="text-[11px] text-slate-500 italic">
                                (Current User)
                              </span>
                            ) : (
                              <select
                                disabled={updatingId === u.id}
                                value={effectiveStatus}
                                onChange={(e) =>
                                  handleAccountStatusChange(
                                    u.id,
                                    e.target.value as UserAccountStatus
                                  )
                                }
                                className="bg-[var(--bg-primary)] border border-slate-700/80 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-50"
                              >
                                <option value="verified">Verified</option>
                                <option value="unverified">Unverified</option>
                                <option value="suspended">Suspended</option>
                              </select>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </RoleGuard>
  )
}
