import { useMemo } from 'react'

import { useAppTheme } from '@/context/ThemeContext'

import { ADMIN_PALETTES, adminTone, type AdminPalette, type AdminTone } from './palettes'

export type { AdminPalette, AdminTone }

/**
 * Builds a screen's StyleSheet for the active theme.
 * `factory` must be a stable (module-level) function: (tone, adminColors) => StyleSheet.create({...}).
 */
export function useAdminTheme<T>(factory: (tone: AdminTone, adminColors: AdminPalette) => T) {
  const { resolvedTheme } = useAppTheme()

  return useMemo(() => {
    const colors = ADMIN_PALETTES[resolvedTheme]
    const tone = adminTone(resolvedTheme)
    return { colors, tone, mode: resolvedTheme, styles: factory(tone, colors) }
  }, [resolvedTheme, factory])
}
