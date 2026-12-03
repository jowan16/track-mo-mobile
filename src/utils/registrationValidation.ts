/**
 * Passwords are case-sensitive, including spaces. Never trim or modify the
 * secret; compare the exact strings and block signup when they differ.
 */
export function getPasswordConfirmationError(password: string, confirmation: string): string | null {
  if (!confirmation) return 'Please confirm your password.'
  if (password !== confirmation) return 'Passwords do not match.'
  return null
}
