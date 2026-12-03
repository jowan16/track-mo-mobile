import { describe, expect, it } from '@jest/globals'
import { isValidVerificationCode, normalizeVerificationCode } from '@/utils/verificationCode'

describe('email verification code entry', () => {
  it('accepts both six-digit codes and currently issued eight-digit codes', () => {
    expect(isValidVerificationCode('123456')).toBe(true)
    expect(isValidVerificationCode('12345678')).toBe(true)
    expect(isValidVerificationCode('001234')).toBe(true)
    expect(isValidVerificationCode('00001234')).toBe(true)
  })

  it('rejects incomplete and non-numeric codes', () => {
    for (const value of ['', '12345', '1234567', '123456789', '12a456']) {
      expect(isValidVerificationCode(value)).toBe(false)
    }
  })

  it('preserves leading zeros, strips formatting and does not truncate an eight-digit code', () => {
    expect(normalizeVerificationCode('00001234')).toBe('00001234')
    expect(normalizeVerificationCode('12 34-56 78')).toBe('12345678')
    expect(normalizeVerificationCode('1234567890')).toBe('12345678')
  })
})
