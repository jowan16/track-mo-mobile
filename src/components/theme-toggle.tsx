import { Platform, Pressable, StyleSheet, View } from 'react-native'

import { useAppTheme } from '@/context/ThemeContext'

type Surface = 'auth' | 'admin'
type Mode = 'light' | 'dark'

// Pill colours: [track, border, active segment, active icon, inactive icon]
const COLORS: Record<Surface, Record<Mode, [string, string, string, string, string]>> = {
  auth: {
    dark: ['rgba(255,255,255,0.08)', 'rgba(255,255,255,0.16)', '#3BE8AB', '#04211A', '#93AEA5'],
    light: ['rgba(12,42,36,0.06)', 'rgba(12,42,36,0.16)', '#0F8A72', '#FFFFFF', '#4B6B62'],
  },
  admin: {
    dark: ['#26332E', '#30413A', '#55C6B0', '#04211A', '#A9B8B1'],
    light: ['#F1F5F3', '#E4E8E5', '#0F766E', '#FFFFFF', '#4B5754'],
  },
}

function SunIcon({ color }: { color: string }) {
  return (
    <View style={icon.box}>
      <View style={[icon.sunCore, { backgroundColor: color }]} />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <View
          key={deg}
          style={[icon.ray, { backgroundColor: color, transform: [{ rotate: `${deg}deg` }, { translateY: -7 }] }]}
        />
      ))}
    </View>
  )
}

function MoonIcon({ color, cut }: { color: string; cut: string }) {
  return (
    <View style={icon.box}>
      <View style={[icon.moonBase, { backgroundColor: color }]} />
      <View style={[icon.moonCut, { backgroundColor: cut }]} />
    </View>
  )
}

/**
 * Light / dark switch. The segment of the active theme is highlighted.
 * `surface="auth"` follows the authentication theme (dark until a theme is chosen);
 * `surface="admin"` follows the saved preference. Both write the same persisted preference.
 */
export function ThemeToggle({ surface }: { surface: Surface }) {
  const { authTheme, resolvedTheme, setPreference } = useAppTheme()
  const mode: Mode = surface === 'auth' ? authTheme : resolvedTheme
  const [track, border, active, activeIcon, inactiveIcon] = COLORS[surface][mode]
  const next: Mode = mode === 'dark' ? 'light' : 'dark'

  return (
    <Pressable
      onPress={() => void setPreference(next)}
      hitSlop={6}
      accessibilityRole="switch"
      accessibilityLabel={mode === 'dark' ? 'Dark mode. Switch to light mode' : 'Light mode. Switch to dark mode'}
      accessibilityState={{ checked: mode === 'dark' }}
      style={[styles.pill, { backgroundColor: track, borderColor: border }]}
    >
      <View style={[styles.segment, mode === 'light' ? { backgroundColor: active } : null]}>
        <SunIcon color={mode === 'light' ? activeIcon : inactiveIcon} />
      </View>
      <View style={[styles.segment, mode === 'dark' ? { backgroundColor: active } : null]}>
        <MoonIcon color={mode === 'dark' ? activeIcon : inactiveIcon} cut={mode === 'dark' ? active : track} />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: 18,
    borderWidth: 1,
    ...Platform.select({ default: {}, web: { cursor: 'pointer' } as object }),
  },
  segment: {
    width: 34,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
})

const icon = StyleSheet.create({
  box: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  sunCore: { width: 8, height: 8, borderRadius: 4 },
  ray: { position: 'absolute', width: 1.8, height: 3, borderRadius: 1 },
  moonBase: { position: 'absolute', width: 13, height: 13, borderRadius: 7, left: 2.5, top: 3 },
  moonCut: { position: 'absolute', width: 11, height: 11, borderRadius: 6, left: 6.5, top: 1 },
})
