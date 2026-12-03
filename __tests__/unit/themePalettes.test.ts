import { describe, expect, it } from '@jest/globals'

import { ADMIN_PALETTES, AUTH_PALETTES, adminTone } from '@/theme/palettes'

function luminance(hex: string) {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('auth palettes', () => {
  it('light and dark define exactly the same tokens', () => {
    expect(Object.keys(AUTH_PALETTES.light).sort()).toEqual(Object.keys(AUTH_PALETTES.dark).sort())
  })

  it('keeps the original dark design values', () => {
    const d = AUTH_PALETTES.dark
    expect(d.bg).toBe('#04120F')
    expect(d.mint).toBe('#3BE8AB')
    expect(d.ink).toBe('#E8F3EF')
    expect(d.cardBg).toBe('rgba(255,255,255,0.05)')
    expect(d.fieldBg).toBe('rgba(255,255,255,0.06)')
    expect(d.cardShadowOpacity).toBe(0)
    expect(d.cardElevation).toBe(0)
  })

  it('light mode text meets WCAG AA (4.5:1) on its surfaces', () => {
    const l = AUTH_PALETTES.light
    expect(contrast(l.ink, l.cardBg)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(l.muted, l.cardBg)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(l.link, l.cardBg)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(l.error, l.cardBg)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(l.onMint, l.mint)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(l.ink, l.bg)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('admin palettes and tone', () => {
  it('light and dark define the same tokens', () => {
    expect(Object.keys(ADMIN_PALETTES.light).sort()).toEqual(Object.keys(ADMIN_PALETTES.dark).sort())
  })

  it('light mode never changes a colour', () => {
    const tone = adminTone('light')
    expect(tone('backgroundColor', '#FFFFFF')).toBe('#FFFFFF')
    expect(tone('color', '#14201C')).toBe('#14201C')
    expect(tone('borderColor', '#E4E8E5')).toBe('#E4E8E5')
  })

  it('dark mode maps surfaces, text and borders by property', () => {
    const tone = adminTone('dark')
    expect(tone('backgroundColor', '#FFFFFF')).toBe('#1B2A26')
    expect(tone('backgroundColor', '#F6F7F5')).toBe('#101A18')
    expect(tone('color', '#14201C')).toBe('#EDF5F1')
    expect(tone('borderBottomColor', '#E4E8E5')).toBe('#30413A')
  })

  it('keeps white text on accent buttons white and leaves unknown colours alone', () => {
    const tone = adminTone('dark')
    expect(tone('color', '#FFFFFF')).toBe('#FFFFFF')
    expect(tone('backgroundColor', '#2563EB')).toBe('#2563EB')
    expect(tone('shadowColor', '#0F172A')).toBe('#0F172A')
  })

  it('dark mode text meets WCAG AA on its surfaces', () => {
    const d = ADMIN_PALETTES.dark
    const tone = adminTone('dark')
    const card = tone('backgroundColor', '#FFFFFF')
    expect(contrast(d.text, card)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(d.muted, card)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(d.primaryText, card)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(d.text, d.background)).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#FFFFFF', d.primary)).toBeGreaterThanOrEqual(4.5)
  })
})
