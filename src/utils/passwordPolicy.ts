export const MIN_PASSWORD_LENGTH = 12

export const PASSWORD_POLICY_MESSAGE =
  'Password must be at least 12 characters and include uppercase and lowercase letters, a number, and a symbol.'

export function getPasswordPolicyError(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return PASSWORD_POLICY_MESSAGE
  }

  if (
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    return PASSWORD_POLICY_MESSAGE
  }

  return null
}
