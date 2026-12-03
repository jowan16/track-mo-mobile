import { describe, expect, it } from '@jest/globals'
import { isValidVerificationCode, normalizeVerificationCode } from '@/utils/verificationCode'

describe('email confirmation code handling', () => {
  it('accepts six and eight digits, including leading zeroes', () => {
    expect(isValidVerificationCode('012345')).toBe(true)
    expect(isValidVerificationCode('00123456')).toBe(true)
  })
  it('rejects partial or long codes', () => {
    for (const code of ['', '12345', '1234567', '123456789', 'abcd12']) {
      expect(isValidVerificationCode(code)).toBe(false)
    }
  })
  it('normalizes pasted code without discarding valid digits', () => {
    expect(normalizeVerificationCode('00 12-34 56')).toBe('00123456')
    expect(normalizeVerificationCode('123456789')).toBe('12345678')
  })
})
