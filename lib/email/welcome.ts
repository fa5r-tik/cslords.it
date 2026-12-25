import { academicYearLabel } from '@/lib/utils/academic'
import {
  escapeHtml,
  resolveSafeSiteUrl,
  sanitizeSingleLine,
  sendSmtpEmail,
} from './smtp'

export interface WelcomeRegistrationEmailParams {
  userId: string
  toEmail: string
  fullName?: string | null
  accountStatus: 'verified' | 'unverified'
  studentId?: string | null
  academicYear?: number | null
  department?: string | null
  semester?: number | null
  siteUrl?: string | null
}

export interface WelcomeEmailContent {
  subject: string
  html: string
  text: string
}

export interface SendWelcomeEmailResult {
  sent: boolean
  reason?: string
}

const WELCOME_DEDUPE_TTL_MS = 24 * 60 * 60 * 1000
const MAX_DEDUPE_ENTRIES = 2000
const recentlySentWelcomeUsers = new Map<string, number>()

function hasRecentlySentWelcome(userId: string, nowMs = Date.now()): boolean {
  const sentAt = recentlySentWelcomeUsers.get(userId)
  if (typeof sentAt === 'number' && nowMs - sentAt < WELCOME_DEDUPE_TTL_MS) {
    return true
  }
  recentlySentWelcomeUsers.delete(userId)
  return false
}

function markWelcomeSent(userId: string, nowMs = Date.now()) {
  if (recentlySentWelcomeUsers.size >= MAX_DEDUPE_ENTRIES) {
    for (const [key, ts] of recentlySentWelcomeUsers.entries()) {
      if (nowMs - ts >= WELCOME_DEDUPE_TTL_MS) {
        recentlySentWelcomeUsers.delete(key)
      }
    }
    if (recentlySentWelcomeUsers.size >= MAX_DEDUPE_ENTRIES) {
      const oldestKey = recentlySentWelcomeUsers.keys().next().value
      if (oldestKey) recentlySentWelcomeUsers.delete(oldestKey)
    }
  }
  recentlySentWelcomeUsers.set(userId, nowMs)
}

/**
 * Builds the bilingual (English + Arabic) registration confirmation email
 * styled to match the CS Lords brand template (`bac/email-corm.html`).
 */
export function buildWelcomeRegistrationEmailContent(
  params: Omit<WelcomeRegistrationEmailParams, 'userId'>
): WelcomeEmailContent {
  const safeOrigin = resolveSafeSiteUrl(params.siteUrl)
  const isVerified = params.accountStatus === 'verified'
  const rawName = sanitizeSingleLine(
    params.fullName?.trim() || params.toEmail.split('@')[0] || 'Student'
  ).slice(0, 120)
  const safeNameHtml = escapeHtml(rawName)
  const safeEmailHtml = escapeHtml(sanitizeSingleLine(params.toEmail))

  const classificationParts: string[] = []
  if (params.academicYear) {
    classificationParts.push(academicYearLabel(params.academicYear))
  }
  if (params.semester) {
    classificationParts.push(`Semester ${params.semester}`)
  }
  if (params.department) {
    classificationParts.push(params.department)
  }
  const classificationText = classificationParts.join(' · ')
  const safeClassificationHtml = classificationText ? escapeHtml(classificationText) : null
  const safeStudentIdHtml = params.studentId
    ? escapeHtml(sanitizeSingleLine(params.studentId))
    : null

  const ctaUrl = isVerified ? `${safeOrigin}/home` : `${safeOrigin}/pending-verification`
  const safeCtaUrlHtml = escapeHtml(ctaUrl)

  const subject = isVerified
    ? 'Welcome to CS Lords — Account Registered Successfully'
    : 'CS Lords — Account Registered (Pending Verification)'

  const headingEn = isVerified
    ? `Welcome to CS Lords, ${safeNameHtml}`
    : `Registration Received, ${safeNameHtml}`

  const bodyEn = isVerified
    ? 'Your ACU Microsoft account has been registered and verified on CS Lords successfully. You now have access to your semester courses, materials, schedules, and announcements.'
    : 'Your ACU Microsoft account has been registered on CS Lords successfully. Your account is currently pending academic classification and administrator review before full access is enabled.'

  const headingAr = isVerified
    ? `أهلاً بك في CS Lords، ${safeNameHtml}`
    : `تم استلام تسجيلك بنجاح، ${safeNameHtml}`

  const bodyAr = isVerified
    ? 'تم تسجيل حسابك الجامعي عبر Microsoft وتفعيله بنجاح في منصة CS Lords. يمكنك الآن الدخول إلى كورساتك والمواد الدراسية والجدول والإعلانات.'
    : 'تم تسجيل حسابك بنجاح عبر حساب Microsoft الجامعي في منصة CS Lords، وهو حالياً قيد المراجعة والتصنيف الأكاديمي من قِبل الإدارة لتفعيل الصلاحيات.'

  const ctaLabel = isVerified ? 'Go to CS Lords →' : 'Check Verification Status →'

  const detailsParts: string[] = [safeEmailHtml]
  if (safeStudentIdHtml) detailsParts.push(`ID: ${safeStudentIdHtml}`)
  if (safeClassificationHtml) detailsParts.push(safeClassificationHtml)
  const detailsLine = detailsParts.join(' &middot; ')
  const ctaHtmlLabel = escapeHtml(ctaLabel)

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
        <h1 style="margin:0 0 12px; font-size:22px; font-weight:800; line-height:1.3; color:#111827;">
          ${headingEn}
        </h1>
        <p style="margin:0 0 12px; font-size:15px; line-height:1.6; color:#374151;">
          ${bodyEn}
        </p>
        <p dir="rtl" style="margin:0 0 18px; font-size:14px; line-height:1.7; color:#374151; text-align:right;">
          ${headingAr} — ${bodyAr}
        </p>

        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td bgcolor="#b31b1b" style="border-radius:8px; padding:14px 28px;">
              <a href="${safeCtaUrlHtml}" style="color:#ffffff; font-size:15px; font-weight:bold; text-decoration:none; display:inline-block;">
                ${ctaHtmlLabel}
              </a>
            </td>
          </tr>
        </table>

        <p style="margin:20px 0 0; font-size:12px; line-height:1.5; color:#6b7280;">
          ${detailsLine}
        </p>
        <p style="margin:8px 0 0; font-size:12px; line-height:1.5; color:#6b7280;">
          CS Lords Platform &middot; Faculty of Computer Science &middot; ACU &middot;
          <a href="${escapeHtml(safeOrigin)}" style="color:#2563eb; text-decoration:none;">${escapeHtml(safeOrigin.replace(/^https?:\/\//, ''))}</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`

  const text = [
    `Welcome to CS Lords, ${rawName}`,
    '',
    isVerified
      ? 'Your ACU Microsoft account has been registered and verified on CS Lords successfully.'
      : 'Your ACU Microsoft account has been registered on CS Lords successfully and is pending administrator review.',
    '',
    `Account Email: ${sanitizeSingleLine(params.toEmail)}`,
    params.studentId ? `Student ID: ${sanitizeSingleLine(params.studentId)}` : null,
    classificationText ? `Classification: ${classificationText}` : null,
    `Open CS Lords: ${ctaUrl}`,
    '',
    isVerified
      ? 'تم تسجيل وتفعيل حسابك الجامعي بنجاح في منصة CS Lords.'
      : 'تم تسجيل حسابك في منصة CS Lords بنجاح وهو حالياً قيد المراجعة والتصنيف الأكاديمي.',
  ]
    .filter((line) => line !== null)
    .join('\n')

  return { subject, html, text }
}

/**
 * Sends a one-time registration confirmation email through Hostinger SMTP
 * (`smtp.hostinger.com`) via Nodemailer without ever throwing or blocking
 * authentication if SMTP credentials are not set or delivery fails.
 */
export async function sendWelcomeRegistrationEmail(
  params: WelcomeRegistrationEmailParams
): Promise<SendWelcomeEmailResult> {
  if (hasRecentlySentWelcome(params.userId)) {
    return { sent: false, reason: 'already_sent' }
  }

  const content = buildWelcomeRegistrationEmailContent(params)
  const result = await sendSmtpEmail({
    to: params.toEmail,
    subject: content.subject,
    html: content.html,
    text: content.text,
    logPrefix: '[WelcomeEmail]',
    logUserId: params.userId,
  })

  if (result.sent) {
    markWelcomeSent(params.userId)
  }

  return result
}
