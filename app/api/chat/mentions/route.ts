import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendMentionNotificationEmail } from '@/lib/email/mention'

const MAX_MENTIONS_PER_MESSAGE = 10

interface MentionRequestBody {
  messageId?: string
  roomId?: string
  mentionedUserIds?: unknown
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { data: senderProfile } = await supabase
    .from('profiles')
    .select('full_name, account_status')
    .eq('id', user.id)
    .maybeSingle()

  if (senderProfile?.account_status !== 'verified') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  let body: MentionRequestBody
  try {
    body = (await request.json()) as MentionRequestBody
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const messageId = typeof body.messageId === 'string' ? body.messageId.trim() : ''
  const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : ''
  const rawIds = Array.isArray(body.mentionedUserIds) ? body.mentionedUserIds : []

  const uniqueRecipientIds = Array.from(
    new Set(
      rawIds
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim())
        .filter((id) => id !== user.id)
    )
  ).slice(0, MAX_MENTIONS_PER_MESSAGE)

  const admin = createAdminClient()

  // Verify the sender actually owns this non-deleted message in this room
  const [{ data: messageRow }, { data: roomRow }] = await Promise.all([
    admin
      .from('chat_messages')
      .select('id, user_id, room_id, content, is_deleted')
      .eq('id', messageId)
      .maybeSingle(),
    admin
      .from('chat_rooms')
      .select('id, name')
      .eq('id', roomId)
      .maybeSingle(),
  ])

  if (
    !messageRow ||
    messageRow.user_id !== user.id ||
    messageRow.room_id !== roomId ||
    messageRow.is_deleted
  ) {
    return NextResponse.json({ error: 'Message not found or unauthorized' }, { status: 403 })
  }

  // Also resolve any manually typed @student_id tokens in message content
  const typedAtTokens = Array.from(
    new Set(
      Array.from(messageRow.content.matchAll(/(?:^|\s)@([A-Za-z0-9_-]{3,32})\b/g)).map((m) =>
        m[1].trim()
      )
    )
  ).slice(0, MAX_MENTIONS_PER_MESSAGE)

  const [byIdRes, byStudentIdRes] = await Promise.all([
    uniqueRecipientIds.length > 0
      ? admin
          .from('profiles')
          .select('id, full_name, email, account_status')
          .in('id', uniqueRecipientIds)
          .eq('account_status', 'verified')
      : Promise.resolve({ data: [] }),
    typedAtTokens.length > 0
      ? admin
          .from('profiles')
          .select('id, full_name, email, account_status')
          .in('student_id', typedAtTokens)
          .eq('account_status', 'verified')
      : Promise.resolve({ data: [] }),
  ])

  const mergedMap = new Map<
    string,
    { id: string; full_name: string | null; email: string | null; account_status: string | null }
  >()
  for (const r of [...(byIdRes.data || []), ...(byStudentIdRes.data || [])]) {
    if (r.id !== user.id && typeof r.email === 'string' && r.email.includes('@')) {
      mergedMap.set(r.id, r)
    }
  }

  const validRecipients = Array.from(mergedMap.values()).slice(0, MAX_MENTIONS_PER_MESSAGE)

  if (validRecipients.length === 0) {
    return NextResponse.json({ notifiedCount: 0 })
  }

  const senderName = senderProfile?.full_name?.trim() || 'A classmate'
  const roomName = roomRow?.name || 'CS Lords Chat'
  const siteUrl = new URL(request.url).origin
  const snippet =
    messageRow.content.trim().length > 100
      ? `${messageRow.content.trim().slice(0, 100)}...`
      : messageRow.content.trim()

  // 1. Insert real-time in-app notifications for live bell + toast alerts
  try {
    const notificationRows = validRecipients.map((recipient) => ({
      user_id: recipient.id,
      type: 'discussion' as const,
      message: `💬 ${senderName} mentioned you in ${roomName}: "${snippet}"`,
      read: false,
    }))
    await admin.from('notifications').insert(notificationRows)
  } catch (notifErr) {
    console.warn('[MentionNotification] Failed to insert in-app notification:', notifErr)
  }

  // 2. Send mention emails via Hostinger SMTP
  const results = await Promise.allSettled(
    validRecipients.map((recipient) =>
      sendMentionNotificationEmail({
        messageId,
        recipientId: recipient.id,
        toEmail: recipient.email as string,
        recipientName: recipient.full_name,
        senderName,
        roomId,
        roomName,
        messageContent: messageRow.content,
        siteUrl,
      })
    )
  )

  const notifiedCount = results.filter(
    (r) => r.status === 'fulfilled' && r.value.sent
  ).length

  return NextResponse.json({ notifiedCount })
}
