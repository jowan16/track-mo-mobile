import { describe, expect, it } from '@jest/globals'
import { isAdminRole, isCurrentProfileRequest, normalizeAppRole } from '@/utils/authHelpers'

describe('authentication role helpers', () => {
  it('normalizes supported roles without case sensitivity', () => {
    expect(normalizeAppRole('ADMIN')).toBe('admin')
    expect(normalizeAppRole('User')).toBe('user')
  })

  it('rejects unsupported or missing roles and identifies admins', () => {
    expect(normalizeAppRole('owner')).toBeNull()
    expect(normalizeAppRole(null)).toBeNull()
    expect(isAdminRole('ADMIN')).toBe(true)
    expect(isAdminRole('user')).toBe(false)
  })
})

describe('in-flight profile request session safety', () => {
  it('accepts the response only for the active mounted session', () => {
    expect(isCurrentProfileRequest('user-a', 'user-a', true)).toBe(true)
    expect(isCurrentProfileRequest('user-a', 'user-a', false)).toBe(false)
  })

  it('ignores responses after logout or switching users', () => {
    expect(isCurrentProfileRequest('user-a', undefined, true)).toBe(false)
    expect(isCurrentProfileRequest('user-a', 'user-b', true)).toBe(false)
  })
})
