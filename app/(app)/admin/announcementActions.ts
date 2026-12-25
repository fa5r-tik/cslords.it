'use server'

import { requireAdmin } from '@/lib/auth/requireAdmin'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  AnnouncementCategory,
  AnnouncementPriority,
  AnnouncementStatus,
} from '@/types/database.types'

async function broadcastPublishedAnnouncementNotification(title: string) {
  try {
    const admin = createAdminClient()
    const { data: users } = await admin
      .from('profiles')
      .select('id')
      .eq('account_status', 'verified')

    if (!users || users.length === 0) return

    const rows = users.map((u) => ({
      user_id: u.id,
      type: 'course' as const,
      message: `📢 New Announcement: ${title}`,
      read: false,
    }))

    for (let i = 0; i < rows.length; i += 100) {
      await admin.from('notifications').insert(rows.slice(i, i + 100))
    }
  } catch (err) {
    console.warn('[AnnouncementNotification] Broadcast failed:', err)
  }
}

interface AnnouncementPayload {
  title: string
  content: string
  category: AnnouncementCategory
  priority: AnnouncementPriority
  status: AnnouncementStatus
  image_url: string | null
  external_url: string | null
  pinned: boolean
  published_date: string | null
}

export async function createAnnouncementAction(payload: AnnouncementPayload) {
  const { userId } = await requireAdmin()
  const supabase = await createClient()
  const { error } = await supabase.from('announcements').insert({ ...payload, author_id: userId })
  if (error) throw new Error(error.message)
  if (payload.status === 'Published') {
    await broadcastPublishedAnnouncementNotification(payload.title)
  }
  return { success: true }
}

export async function updateAnnouncementAction(
  announcementId: string,
  payload: Partial<AnnouncementPayload>
) {
  await requireAdmin()
  const supabase = await createClient()
  const { error } = await supabase.from('announcements').update(payload).eq('id', announcementId)
  if (error) throw new Error(error.message)
  return { success: true }
}

export async function deleteAnnouncementAction(announcementId: string) {
  await requireAdmin()
  const supabase = await createClient()
  const { error } = await supabase.from('announcements').delete().eq('id', announcementId)
  if (error) throw new Error(error.message)
  return { success: true }
}

export async function toggleAnnouncementPinAction(announcementId: string, pinned: boolean) {
  await requireAdmin()
  const supabase = await createClient()
  const { error } = await supabase.from('announcements').update({ pinned }).eq('id', announcementId)
  if (error) throw new Error(error.message)
  return { success: true }
}

export async function toggleAnnouncementPublishAction(
  announcementId: string,
  newStatus: AnnouncementStatus,
  publishedDate: string | null
) {
  await requireAdmin()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('announcements')
    .update({ status: newStatus, published_date: publishedDate })
    .eq('id', announcementId)
    .select('title')
    .single()
  if (error) throw new Error(error.message)
  if (newStatus === 'Published' && data?.title) {
    await broadcastPublishedAnnouncementNotification(data.title)
  }
  return { success: true }
}
