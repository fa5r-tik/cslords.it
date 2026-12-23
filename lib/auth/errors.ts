/**
 * Centralized, non-sensitive authentication error codes and bilingual messages.
 * Raw OAuth provider payloads, tokens, and internal stack traces must never be
 * forwarded to the browser.
 */

export type AuthErrorCode =
  | 'oauth_cancelled'
  | 'oauth_failed'
  | 'provider_disabled'
  | 'unauthorized_org'
  | 'invalid_tenant'
  | 'missing_email'
  | 'unverified_email'
  | 'account_linking_required'
  | 'account_pending'
  | 'account_suspended'
  | 'session_expired'
  | 'missing_code'
  | 'profile_provisioning_failed'
  | 'network_error'
  | 'unexpected_error'

export interface BilingualAuthMessage {
  en: string
  ar: string
}

const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, BilingualAuthMessage> = {
  oauth_cancelled: {
    en: 'Microsoft sign-in was cancelled. You can try again or sign in with your university email and password.',
    ar: 'تم إلغاء تسجيل الدخول عبر Microsoft. يمكنك المحاولة مرة أخرى أو استخدام البريد الجامعي وكلمة المرور.',
  },
  oauth_failed: {
    en: 'Microsoft authentication could not be completed. Please try again.',
    ar: 'تعذر إتمام المصادقة عبر Microsoft. يرجى المحاولة مرة أخرى.',
  },
  provider_disabled: {
    en: 'Microsoft sign-in is currently unavailable. Please use your university email and password or contact support.',
    ar: 'تسجيل الدخول عبر Microsoft غير متاح حالياً. يرجى استخدام البريد الجامعي وكلمة المرور أو التواصل مع الدعم.',
  },
  unauthorized_org: {
    en: 'Access is restricted to authorized Ahram Canadian University (ACU) organizational Microsoft accounts.',
    ar: 'الدخول مقتصر على حسابات Microsoft المؤسسية المعتمدة التابعة لجامعة الأهرام الكندية (ACU) فقط.',
  },
  invalid_tenant: {
    en: 'Your Microsoft account does not belong to the authorized ACU organizational directory.',
    ar: 'حساب Microsoft المستخدم لا ينتمي إلى المؤسسة الجامعية المعتمدة لجامعة الأهرام الكندية.',
  },
  missing_email: {
    en: 'Your Microsoft account did not provide a valid organizational email address.',
    ar: 'لم يقم حساب Microsoft بتوفير بريد إلكتروني جامعي صالح.',
  },
  unverified_email: {
    en: 'Your Microsoft account email could not be verified. Please verify your institutional email or contact IT support.',
    ar: 'تعذر التحقق من ملكية البريد الإلكتروني لحساب Microsoft. يرجى التحقق من بريدك المؤسسي أو التواصل مع الدعم.',
  },
  account_linking_required: {
    en: 'An existing CS Lords account matches your university profile, but automatic linking could not be safely completed. Sign in with your existing credentials or contact support@cslords.it.',
    ar: 'يوجد حساب حالي في CS Lords مرتبط ببياناتك الجامعية، وتعذر ربطه تلقائياً بشكل آمن. سجل الدخول ببياناتك الحالية أو تواصل مع support@cslords.it.',
  },
  account_pending: {
    en: 'Your ACU Microsoft identity is authenticated, and your account is currently pending administrative verification.',
    ar: 'تم التحقق من هويتك الجامعية عبر Microsoft، وحسابك قيد المراجعة والتفعيل من قبل الإدارة.',
  },
  account_suspended: {
    en: 'Your account is currently suspended. Please contact support@cslords.it for assistance.',
    ar: 'عذراً، حسابك موقوف حالياً. يرجى التواصل مع الدعم الفني عبر support@cslords.it.',
  },
  session_expired: {
    en: 'Your sign-in session expired before completion. Please start the Microsoft sign-in flow again.',
    ar: 'انتهت صلاحية جلسة تسجيل الدخول قبل اكتمالها. يرجى بدء تسجيل الدخول عبر Microsoft مرة أخرى.',
  },
  missing_code: {
    en: 'Authentication callback was missing a valid authorization code. Please try signing in again.',
    ar: 'رابط العودة يفتقد رمز التحقق المطلوب. يرجى إعادة محاولة تسجيل الدخول.',
  },
  profile_provisioning_failed: {
    en: 'We verified your Microsoft identity, but could not initialize your CS Lords profile. Please try again or contact support.',
    ar: 'تم التحقق من حساب Microsoft، لكن تعذر تجهيز ملفك الشخصي. يرجى المحاولة لاحقاً أو التواصل مع الدعم.',
  },
  network_error: {
    en: 'A network error occurred while connecting to Microsoft authentication. Please check your connection and try again.',
    ar: 'حدث خطأ في الشبكة أثناء الاتصال بخدمة Microsoft. يرجى التحقق من الاتصال والمحاولة مجدداً.',
  },
  unexpected_error: {
    en: 'An unexpected authentication error occurred. Please try again.',
    ar: 'حدث خطأ غير متوقع أثناء المصادقة. يرجى المحاولة مرة أخرى.',
  },
}

const KNOWN_ERROR_CODES = new Set<string>(Object.keys(AUTH_ERROR_MESSAGES))

export function isAuthErrorCode(value: string | null | undefined): value is AuthErrorCode {
  return typeof value === 'string' && KNOWN_ERROR_CODES.has(value)
}

export function getAuthErrorMessage(
  codeOrLegacyMsg: string | null | undefined
): BilingualAuthMessage | null {
  if (!codeOrLegacyMsg) {
    return null
  }

  const trimmed = codeOrLegacyMsg.trim()
  if (!trimmed) {
    return null
  }

  if (isAuthErrorCode(trimmed)) {
    return AUTH_ERROR_MESSAGES[trimmed]
  }

  // Legacy callback redirects (e.g. OTP verification expired)
  const lower = trimmed.toLowerCase()
  if (lower.includes('expired') || lower.includes('invalid')) {
    return {
      en: 'Verification link expired or is invalid. Please request a new one or sign in.',
      ar: 'انتهت صلاحية رابط التحقق أو أنه غير صالح. يرجى طلب رابط جديد أو تسجيل الدخول.',
    }
  }

  return AUTH_ERROR_MESSAGES.oauth_failed
}

/**
 * Maps OAuth callback query parameters (`error`, `error_code`, `error_description`)
 * into safe internal error codes without leaking provider internals.
 */
export function mapOAuthCallbackError(
  errorParam?: string | null,
  errorCodeParam?: string | null,
  errorDescParam?: string | null
): AuthErrorCode {
  const combined = `${errorParam ?? ''} ${errorCodeParam ?? ''} ${errorDescParam ?? ''}`.toLowerCase()

  if (
    combined.includes('access_denied') ||
    combined.includes('user_cancelled') ||
    combined.includes('cancelled') ||
    combined.includes('canceled') ||
    combined.includes('aadsts65004')
  ) {
    return 'oauth_cancelled'
  }

  if (
    combined.includes('provider_disabled') ||
    combined.includes('provider is not enabled') ||
    combined.includes('oauth_provider_not_supported') ||
    combined.includes('unsupported provider')
  ) {
    return 'provider_disabled'
  }

  if (
    combined.includes('provider_email_needs_verification') ||
    combined.includes('email_not_confirmed') ||
    combined.includes('unverified')
  ) {
    return 'unverified_email'
  }

  if (
    combined.includes('aadsts50020') ||
    combined.includes('aadsts90002') ||
    combined.includes('tenant') ||
    combined.includes('issuer')
  ) {
    return 'unauthorized_org'
  }

  if (
    combined.includes('bad_code_verifier') ||
    combined.includes('flow_state_expired') ||
    combined.includes('flow_state_not_found') ||
    combined.includes('session_expired') ||
    combined.includes('expired')
  ) {
    return 'session_expired'
  }

  if (combined.includes('email')) {
    return 'missing_email'
  }

  return 'oauth_failed'
}

/**
 * Maps client-side `signInWithOAuth` errors into safe error codes.
 */
export function mapOAuthInitiationError(err: { code?: string; message?: string; status?: number } | null | undefined): AuthErrorCode {
  if (!err) return 'unexpected_error'

  const msg = (err.message || '').toLowerCase()
  const code = (err.code || '').toLowerCase()

  if (
    code === 'provider_disabled' ||
    code === 'oauth_provider_not_supported' ||
    msg.includes('provider is not enabled') ||
    msg.includes('unsupported provider')
  ) {
    return 'provider_disabled'
  }

  if (
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('timeout') ||
    err.status === 0
  ) {
    return 'network_error'
  }

  return 'oauth_failed'
}
