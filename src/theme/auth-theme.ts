import { useAppTheme } from '@/context/ThemeContext'

import { AUTH_PALETTES, type AuthPalette, type ThemeMode } from './palettes'

export type { AuthPalette, ThemeMode }

/** Authentication screens: dark (original design) until the person picks a theme. */
export function useAuthMode(): ThemeMode {
  return useAppTheme().authTheme
}

export function useAuthPalette(): AuthPalette {
  return AUTH_PALETTES[useAuthMode()]
}
