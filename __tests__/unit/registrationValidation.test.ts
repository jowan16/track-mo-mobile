import { describe, expect, it } from '@jest/globals'
import { getPasswordConfirmationError } from '@/utils/registrationValidation'

describe('signup password confirmation', () => {
  it('rejects a missing confirmation', () => {
    expect(getPasswordConfirmationError('MyStrongPass#8', '')).toBe('Please confirm your password.')
  })

  it('rejects mismatched passwords, including case and whitespace', () => {
    expect(getPasswordConfirmationError('MyStrongPass#8', 'MyStrongPass#9')).toBe('Passwords do not match.')
    expect(getPasswordConfirmationError('MyStrongPass#8', 'myStrongPass#8')).toBe('Passwords do not match.')
    expect(getPasswordConfirmationError('MyStrongPass#8', 'MyStrongPass#8 ')).toBe('Passwords do not match.')
  })

  it('accepts only exactly matching passwords', () => {
    expect(getPasswordConfirmationError('MyStrongPass#8', 'MyStrongPass#8')).toBeNull()
  })
})
