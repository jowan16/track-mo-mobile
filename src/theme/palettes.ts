/**
 * Central colour tokens for the authentication and admin interfaces.
 * Dark auth values are the original design and must not change.
 */

export type ThemeMode = 'light' | 'dark'

// ---------------------------------------------------------------- authentication
const AUTH_DARK = {
  bg: '#04120F',
  mint: '#3BE8AB',
  mintPressed: '#2FD196',
  ink: '#E8F3EF',
  muted: '#93AEA5',
  placeholder: '#7F9A91',
  link: '#6FF0C2',
  line: 'rgba(255,255,255,0.14)',
  error: '#FDA29B',
  onMint: '#04211A',
  glowStart: 'rgba(59,232,171,0.22)',
  glowEnd: 'rgba(59,232,171,0)',
  cardBg: 'rgba(255,255,255,0.05)',
  cardBorder: 'rgba(255,255,255,0.12)',
  cardShadowOpacity: 0,
  cardElevation: 0,
  fieldBg: 'rgba(255,255,255,0.06)',
  fieldFocusBg: 'rgba(255,255,255,0.1)',
  focusBorder: '#3BE8AB',
  brandTile: '#E6F4ED',
  errBg: 'rgba(180,35,24,0.18)',
  errBorder: 'rgba(253,162,155,0.4)',
  okBg: 'rgba(59,232,171,0.12)',
  okBorder: 'rgba(59,232,171,0.4)',
  okText: '#BFF5E1',
  statusOkBg: 'rgba(59,232,171,0.14)',
  statusOk: '#3BE8AB',
  infoBg: 'rgba(59,232,171,0.1)',
  infoBorder: 'rgba(59,232,171,0.32)',
  checkBorder: 'rgba(255,255,255,0.3)',
  checkBg: 'rgba(255,255,255,0.06)',
  secondaryPressedBg: 'rgba(59,232,171,0.12)',
  legalBody: '#B7CEC6',
}

export type AuthPalette = typeof AUTH_DARK

const AUTH_LIGHT: AuthPalette = {
  bg: '#F3F8F5',
  mint: '#3BE8AB',
  mintPressed: '#2FD196',
  ink: '#0C2A24',
  muted: '#4B6B62',
  placeholder: '#566F67',
  link: '#0B7457',
  line: 'rgba(12,42,36,0.18)',
  error: '#B42318',
  onMint: '#04211A',
  glowStart: 'rgba(59,232,171,0.30)',
  glowEnd: 'rgba(59,232,171,0)',
  cardBg: '#FFFFFF',
  cardBorder: 'rgba(12,42,36,0.10)',
  cardShadowOpacity: 0.08,
  cardElevation: 3,
  fieldBg: 'rgba(12,42,36,0.045)',
  fieldFocusBg: '#FFFFFF',
  focusBorder: '#0F8A72',
  brandTile: '#E6F4ED',
  errBg: 'rgba(180,35,24,0.08)',
  errBorder: 'rgba(180,35,24,0.35)',
  okBg: 'rgba(15,138,114,0.09)',
  okBorder: 'rgba(15,138,114,0.4)',
  okText: '#0B5E49',
  statusOkBg: 'rgba(15,138,114,0.12)',
  statusOk: '#0F8A72',
  infoBg: 'rgba(15,138,114,0.08)',
  infoBorder: 'rgba(15,138,114,0.3)',
  checkBorder: 'rgba(12,42,36,0.35)',
  checkBg: 'rgba(12,42,36,0.04)',
  secondaryPressedBg: 'rgba(15,138,114,0.10)',
  legalBody: '#35564D',
}

export const AUTH_PALETTES: Record<ThemeMode, AuthPalette> = {
  dark: AUTH_DARK,
  light: AUTH_LIGHT,
}

// ---------------------------------------------------------------- admin
export type AdminPalette = {
  primary: string
  /** Teal used for text and icons (lighter in dark mode so it stays readable). */
  primaryText: string
  text: string
  muted: string
  border: string
  background: string
  success: string
  danger: string
}

export const ADMIN_PALETTES: Record<ThemeMode, AdminPalette> = {
  light: {
    primary: '#0F766E',
    primaryText: '#0F766E',
    text: '#14201C',
    muted: '#4B5754',
    border: '#E4E8E5',
    background: '#F6F7F5',
    success: '#15803D',
    danger: '#B42318',
  },
  dark: {
    primary: '#0F766E',
    primaryText: '#55C6B0',
    text: '#EDF5F1',
    muted: '#A9B8B1',
    border: '#30413A',
    background: '#101A18',
    success: '#6EE7A0',
    danger: '#FFAFA5',
  },
}

/** Light value -> dark value, per kind of property. Anything not listed is left unchanged. */
const DARK_BACKGROUND: Record<string, string> = {
  '#FFFFFF': '#1B2A26', '#F6F7F5': '#101A18', '#F8FAF9': '#161F1C',
  '#F1F5F3': '#26332E', '#F2F6F4': '#26332E', '#EEF3F1': '#26332E',
  '#EAF1EE': '#2C3B35', '#E4ECE9': '#2C3B35', '#E8EEEB': '#2C3B35', '#E4E8E5': '#34423C',
  '#E6F4F1': '#203D36', '#E6F4ED': '#203D36', '#E9F3F0': '#203D36',
  '#DCEFEA': '#24473F', '#CFE9E4': '#2A5249', '#D9F3E8': '#173D2B',
  '#FEECEC': '#3A2423', '#FFF1F0': '#3A2423', '#FFEAE6': '#3A2423', '#FDE9E6': '#3A2423',
  '#FFFBFA': '#2E1E1D', '#FEE2E2': '#4A2B29',
  '#F0FDF4': '#173D2B', '#DCFCE7': '#1F4D36',
}
const DARK_LINE: Record<string, string> = {
  '#E4E8E5': '#30413A', '#EAF1EE': '#26332E', '#EEF3F1': '#26332E', '#BFE0D9': '#2E5A50',
  '#FECACA': '#7A2A24', '#F1DCD8': '#5A3330', '#BBF7D0': '#1F5A3A', '#00000018': '#FFFFFF18',
}
const DARK_TEXT: Record<string, string> = {
  '#14201C': '#EDF5F1', '#4B5754': '#A9B8B1', '#6B7A75': '#8FA39B', '#30413A': '#C9D6D0',
  '#34413B': '#C9D6D0', '#68756F': '#8FA39B', '#647C70': '#8FA39B', '#0F766E': '#55C6B0',
  '#B42318': '#FFAFA5', '#B64B45': '#FFAFA5', '#15803D': '#6EE7A0', '#166534': '#6EE7A0',
}

export type AdminTone = (prop: string, hex: string) => string

export function adminTone(mode: ThemeMode): AdminTone {
  if (mode === 'light') return (_prop, hex) => hex
  return (prop, hex) => {
    const key = hex.toUpperCase()
    if (/^background/i.test(prop)) return DARK_BACKGROUND[key] ?? hex
    if (/^border.*color$/i.test(prop)) return DARK_LINE[key] ?? hex
    if (/^(color|tintColor)$/i.test(prop)) return DARK_TEXT[key] ?? hex
    return hex
  }
}
