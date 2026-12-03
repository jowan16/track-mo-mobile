/**
 * Supabase controls the length of emailed OTPs on the hosted Auth server.
 * Accept existing 8-digit codes alongside the preferred 6-digit setting
 * during the transition. Never truncate a valid code or convert to Number
 * (leading zeros are significant).
 */
export const normalizeVerificationCode = (value: string): string =>
  value.replace(/\D/g, '').slice(0, 8)

export const isValidVerificationCode = (value: string): boolean =>
  /^(?:\d{6}|\d{8})$/.test(value)
