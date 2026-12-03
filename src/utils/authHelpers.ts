export type AppRole = 'admin' | 'user'

export function normalizeAppRole(role: string | null | undefined): AppRole | null {
  const normalized = role?.toLowerCase()
  return normalized === 'admin' || normalized === 'user' ? normalized : null
}

export function isAdminRole(role: string | null | undefined) {
  return normalizeAppRole(role) === 'admin'
}

/** Ignore profile responses that belong to a signed-out or replaced session. */
export function isCurrentProfileRequest(
  requestedUserId: string,
  currentUserId: string | undefined,
  mounted: boolean,
): boolean {
  return mounted && requestedUserId === currentUserId
}
