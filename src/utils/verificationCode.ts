/** Match hosted Supabase email OTPs without losing leading zeros. */
export const normalizeVerificationCode = (value: string): string =>
  value.replace(/\D/g, '').slice(0, 8)

export const isValidVerificationCode = (value: string): boolean =>
  /^(?:\d{6}|\d{8})$/.test(value)
