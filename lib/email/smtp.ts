import nodemailer from 'nodemailer'

export interface HostingerSmtpConfig {
  host: string
  port: number
  secure: boolean
  user: string
  pass: string
  from: string
  fromDisplayName: string
  fromEmail: string
}

export interface SendSmtpMailParams {
  to: string
  subject: string
  html: string
  text: string
  logPrefix?: string
  logUserId?: string
}

export interface SendSmtpMailResult {
  sent: boolean
  reason?: string
}

const DEFAULT_SENDER_NAME = 'Cs Lords'
const DEFAULT_SENDER_EMAIL = 'noreply@cslords.it'

export function cleanupEnvValue(value: string | undefined): string {
  return value ? value.trim().replace(/^["']|["']$/g, '') : ''
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function sanitizeSingleLine(value: string): string {
  return value.replace(/[\r\n\t]+/g, ' ').trim()
}

export function resolveSafeSiteUrl(siteUrl?: string | null): string {
  const candidate = (siteUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://cslords.it').trim()
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin
    }
  } catch {
    // Fall back to canonical production domain
  }
  return 'https://cslords.it'
}

export function formatSmtpFromAddress(rawFrom: string): {
  from: string
  displayName: string
  email: string
} {
  const cleaned = sanitizeSingleLine(rawFrom)
  if (!cleaned) {
    return {
      from: `"${DEFAULT_SENDER_NAME}" <${DEFAULT_SENDER_EMAIL}>`,
      displayName: DEFAULT_SENDER_NAME,
      email: DEFAULT_SENDER_EMAIL,
    }
  }
  const angleMatch = cleaned.match(/^(.*?)<\s*([^<>\s]+@[^<>\s]+)\s*>$/)
  if (angleMatch) {
    const safeDisplay =
      angleMatch[1].replace(/["\\<>]/g, '').trim() || DEFAULT_SENDER_NAME
    const email = angleMatch[2].trim().toLowerCase()
    return {
      from: `"${safeDisplay}" <${email}>`,
      displayName: safeDisplay,
      email,
    }
  }
  if (cleaned.includes('@')) {
    const email = cleaned.toLowerCase()
    return {
      from: `"${DEFAULT_SENDER_NAME}" <${email}>`,
      displayName: DEFAULT_SENDER_NAME,
      email,
    }
  }
  const safeDisplay = cleaned.replace(/["\\<>]/g, '').trim() || DEFAULT_SENDER_NAME
  return {
    from: `"${safeDisplay}" <${DEFAULT_SENDER_EMAIL}>`,
    displayName: safeDisplay,
    email: DEFAULT_SENDER_EMAIL,
  }
}

function isSenderOwnershipError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const anyErr = err as { responseCode?: unknown; message?: unknown; response?: unknown }
  if (anyErr.responseCode === 553) return true
  const msg = `${String(anyErr.message ?? '')} ${String(anyErr.response ?? '')}`.toLowerCase()
  return (
    msg.includes('553') ||
    msg.includes('not owned by user') ||
    msg.includes('sender address rejected')
  )
}

export function resolveHostingerSmtpConfig(): HostingerSmtpConfig | null {
  const user = sanitizeSingleLine(cleanupEnvValue(process.env.SMTP_USER))
  const pass = cleanupEnvValue(process.env.SMTP_PASS)
  if (!user || !pass) {
    return null
  }

  const host =
    sanitizeSingleLine(cleanupEnvValue(process.env.SMTP_HOST)) || 'smtp.hostinger.com'

  const rawPort = Number(cleanupEnvValue(process.env.SMTP_PORT) || '465')
  const port = Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : 465

  const rawSecure = cleanupEnvValue(process.env.SMTP_SECURE).toLowerCase()
  const secure =
    rawSecure === 'true' ? true : rawSecure === 'false' ? false : port === 465

  const formattedFrom = formatSmtpFromAddress(cleanupEnvValue(process.env.SMTP_FROM))

  return {
    host,
    port,
    secure,
    user,
    pass,
    from: formattedFrom.from,
    fromDisplayName: formattedFrom.displayName,
    fromEmail: formattedFrom.email,
  }
}

/**
 * Sends an email via Hostinger SMTP using Nodemailer with automatic 553 alias fallback.
 * Never throws so caller flows remain non-blocking.
 */
export async function sendSmtpEmail(params: SendSmtpMailParams): Promise<SendSmtpMailResult> {
  const prefix = params.logPrefix || '[Email]'
  const smtpConfig = resolveHostingerSmtpConfig()
  if (!smtpConfig) {
    console.info(`${prefix} Skipped: SMTP_USER / SMTP_PASS are not configured.`)
    return { sent: false, reason: 'missing_smtp_config' }
  }

  const toEmail = sanitizeSingleLine(params.to)
  if (!toEmail || !toEmail.includes('@')) {
    return { sent: false, reason: 'invalid_recipient' }
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpConfig.host,
      port: smtpConfig.port,
      secure: smtpConfig.secure,
      auth: {
        user: smtpConfig.user,
        pass: smtpConfig.pass,
      },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 6000,
    })

    const baseMail = {
      to: toEmail,
      subject: sanitizeSingleLine(params.subject),
      html: params.html,
      text: params.text,
    }

    try {
      await transporter.sendMail({
        from: smtpConfig.from,
        ...baseMail,
      })
    } catch (primaryErr: unknown) {
      if (
        isSenderOwnershipError(primaryErr) &&
        smtpConfig.fromEmail !== smtpConfig.user.toLowerCase()
      ) {
        const fallbackFrom = `"${smtpConfig.fromDisplayName}" <${smtpConfig.user}>`
        console.warn(
          `${prefix} Sender ${smtpConfig.fromEmail} rejected by SMTP; retrying with authenticated mailbox ${smtpConfig.user}.`
        )
        await transporter.sendMail({
          from: fallbackFrom,
          ...baseMail,
        })
      } else {
        throw primaryErr
      }
    }

    return { sent: true }
  } catch (err: unknown) {
    const reason =
      err instanceof Error ? err.message.slice(0, 120) : 'smtp_send_error'
    const targetLabel = params.logUserId ? ` for user ${params.logUserId}` : ''
    console.warn(`${prefix} SMTP delivery failed${targetLabel}: ${reason}`)
    return { sent: false, reason: 'smtp_error' }
  }
}
