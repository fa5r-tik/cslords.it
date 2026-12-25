import {
  escapeHtml,
  resolveSafeSiteUrl,
  sanitizeSingleLine,
  sendSmtpEmail,
} from './smtp'

export interface MentionEmailParams {
  recipientId: string
  toEmail: string
  recipientName?: string | null
  senderName: string
  roomId: string
  roomName: string
  messageContent: string
  siteUrl?: string | null
}

const MENTION_DEDUPE_TTL_MS = 10 * 60 * 1000
const MAX_MENTION_DEDUPE = 3000
const recentlySentMentions = new Map<string, number>()

function hasRecentlySentMention(key: string, nowMs = Date.now()): boolean {
  const sentAt = recentlySentMentions.get(key)
  if (typeof sentAt === 'number' && nowMs - sentAt < MENTION_DEDUPE_TTL_MS) {
    return true
  }
  recentlySentMentions.delete(key)
  return false
}

function markMentionSent(key: string, nowMs = Date.now()) {
  if (recentlySentMentions.size >= MAX_MENTION_DEDUPE) {
    for (const [k, ts] of recentlySentMentions.entries()) {
      if (nowMs - ts >= MENTION_DEDUPE_TTL_MS) {
        recentlySentMentions.delete(k)
      }
    }
    if (recentlySentMentions.size >= MAX_MENTION_DEDUPE) {
      const oldestKey = recentlySentMentions.keys().next().value
      if (oldestKey) recentlySentMentions.delete(oldestKey)
    }
  }
  recentlySentMentions.set(key, nowMs)
}

export function buildMentionEmailContent(
  params: Omit<MentionEmailParams, 'recipientId'> & { messageId?: string }
) {
  const safeOrigin = resolveSafeSiteUrl(params.siteUrl)
  const recipientName = sanitizeSingleLine(
    params.recipientName?.trim() || params.toEmail.split('@')[0] || 'Student'
  ).slice(0, 120)
  const senderName = sanitizeSingleLine(params.senderName || 'A classmate').slice(0, 120)
  const roomName = sanitizeSingleLine(params.roomName || 'CS Lords Chat').slice(0, 120)
  const previewRaw = params.messageContent.trim().slice(0, 320)
  const previewDisplay =
    params.messageContent.trim().length > 320 ? `${previewRaw}...` : previewRaw

  const safeRecipientHtml = escapeHtml(recipientName)
  const safeSenderHtml = escapeHtml(senderName)
  const safeRoomHtml = escapeHtml(roomName)
  const safePreviewHtml = escapeHtml(previewDisplay).replace(/\r?\n/g, '<br />')

  const chatUrl = params.messageId
    ? `${safeOrigin}/chat?room=${encodeURIComponent(params.roomId)}&msg=${encodeURIComponent(params.messageId)}`
    : `${safeOrigin}/chat?room=${encodeURIComponent(params.roomId)}`
  const safeChatUrlHtml = escapeHtml(chatUrl)

  const subject = `${senderName} mentioned you in ${roomName} — CS Lords`

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0; padding:24px 12px; font-family:'Segoe UI', Arial, sans-serif;">
  <table role="presentation" align="center" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:100%; margin:0 auto;">
    <tr>
      <td style="padding:0;">
        <img src="https://user85218.na.imgto.link/public/20261225/8495df32c28bcec0dca47354-banner-email.avif?__imgto_raw=1" width="600" alt="CS Lords" style="display:block; width:100%; height:auto; border:0; border-radius:12px;" />
      </td>
    </tr>
    <tr>
      <td style="padding:28px 24px 16px;">
        <h1 style="margin:0 0 10px; font-size:21px; font-weight:800; line-height:1.35; color:#111827;">
          You were mentioned in ${safeRoomHtml}
        </h1>
        <p style="margin:0 0 12px; font-size:15px; line-height:1.6; color:#374151;">
          Hi ${safeRecipientHtml}, <strong>${safeSenderHtml}</strong> mentioned you in <strong>${safeRoomHtml}</strong>:
        </p>
        <p dir="rtl" style="margin:0 0 16px; font-size:14px; line-height:1.7; color:#374151; text-align:right;">
          مرحباً ${safeRecipientHtml}، قام <strong>${safeSenderHtml}</strong> بالإشارة إليك (منشن) في غرفة <strong>${safeRoomHtml}</strong>:
        </p>

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px; border-left:4px solid #2563eb; background-color:#f3f4f6; border-radius:6px;">
          <tr>
            <td style="padding:14px 16px; font-size:14px; line-height:1.6; color:#1f2937;">
              ${safePreviewHtml}
            </td>
          </tr>
        </table>

        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td bgcolor="#b31b1b" style="border-radius:8px; padding:13px 26px;">
              <a href="${safeChatUrlHtml}" style="color:#ffffff; font-size:15px; font-weight:bold; text-decoration:none; display:inline-block;">
                Open Chat &rarr;
              </a>
            </td>
          </tr>
        </table>

        <p style="margin:20px 0 0; font-size:12px; line-height:1.5; color:#6b7280;">
          CS Lords Platform &middot; Faculty of Computer Science &middot; ACU &middot;
          <a href="${escapeHtml(safeOrigin)}" style="color:#2563eb; text-decoration:none;">${escapeHtml(safeOrigin.replace(/^https?:\/\//, ''))}</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`

  const text = [
    `Hi ${recipientName},`,
    '',
    `${senderName} mentioned you in ${roomName}:`,
    `"${previewDisplay}"`,
    '',
    `Open Chat: ${chatUrl}`,
    '',
    `قام ${senderName} بالإشارة إليك في ${roomName}.`,
  ].join('\n')

  return { subject, html, text }
}

export async function sendMentionNotificationEmail(
  params: MentionEmailParams & { messageId: string }
) {
  const dedupeKey = `${params.messageId}:${params.recipientId}`
  if (hasRecentlySentMention(dedupeKey)) {
    return { sent: false, reason: 'already_sent' }
  }

  const content = buildMentionEmailContent(params)
  const res = await sendSmtpEmail({
    to: params.toEmail,
    subject: content.subject,
    html: content.html,
    text: content.text,
    logPrefix: '[MentionEmail]',
    logUserId: params.recipientId,
  })

  if (res.sent) {
    markMentionSent(dedupeKey)
  }

  return res
}
