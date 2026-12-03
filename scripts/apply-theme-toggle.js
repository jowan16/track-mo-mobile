#!/usr/bin/env node
/**
 * Makes the authentication and admin screens theme-aware (light / dark).
 * UI only: no authentication, database or navigation logic is touched.
 *
 *   - Auth kit + Login: colours move into a palette (dark values are the original design, unchanged),
 *     a Light palette is added, and a sun/moon toggle is placed at the top right.
 *   - Admin screens: each StyleSheet becomes a theme factory; hex colours are mapped for dark mode.
 *   - Admin header: gets the same toggle.
 *
 * Requires the new files from this branch: src/theme/*, src/components/theme-toggle.tsx,
 * src/context/ThemeContext.tsx.
 * Safe to run twice. Nothing is written unless every step matched.
 * Run from the project root:  node scripts/apply-theme-toggle.js
 */
const fs = require('fs')
const path = require('path')

if (!fs.existsSync('src/app')) {
  console.log('Run this from the project root (the folder that contains src/).')
  process.exit(1)
}
for (const need of ['src/theme/palettes.ts', 'src/theme/admin-theme.ts', 'src/theme/auth-theme.ts', 'src/components/theme-toggle.tsx']) {
  if (!fs.existsSync(need)) {
    console.log(`Missing ${need}. Pull the branch that contains the theme files first.`)
    process.exit(1)
  }
}
const ts = require(path.join(process.cwd(), 'node_modules/typescript'))

const out = new Map()
const read = (f) => (out.has(f) ? out.get(f) : fs.readFileSync(f, 'utf8'))
const fail = (msg) => {
  console.log(`STOPPED: ${msg}\nNothing was changed.`)
  process.exit(1)
}

function replaceOnce(src, from, to, label, expected = 1) {
  const count = src.split(from).length - 1
  if (count !== expected) fail(`${label}: expected ${expected} match(es), found ${count}`)
  return src.split(from).join(to)
}

function addImports(src, lines) {
  const idx = [...src.matchAll(/^import .*$/gm)]
  let last = null
  // last complete import statement (handles multi-line imports)
  const sf = ts.createSourceFile('x.tsx', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  sf.statements.forEach((s) => { if (ts.isImportDeclaration(s)) last = s })
  const at = last ? last.getEnd() : 0
  return src.slice(0, at) + '\n' + lines.join('\n') + src.slice(at)
}

// ============================================================ ADMIN
const ADMIN_FILES = [
  ...fs.readdirSync('src/app/(admin)').filter((f) => f.endsWith('.tsx')).map((f) => `src/app/(admin)/${f}`),
  'src/components/admin/AdminShell.tsx',
]
const COLOR_PROP = /^(background|backgroundColor|color|tintColor|border\w*Color)$/
const TEXT_PROP = /^(color|tintColor)$/

function ctxName(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isArrayLiteralExpression(p)) return null
    if (ts.isPropertyAssignment(p)) return p.name.getText()
    if (ts.isJsxAttribute(p)) return p.name.getText()
    if (ts.isBlock(p) || ts.isArrowFunction(p) || ts.isFunctionDeclaration(p) || ts.isStatement(p)) return null
  }
  return null
}

function transformAdmin(file) {
  let src = read(file)
  if (src.includes('useAdminTheme')) return
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const edits = []
  let styleDecl = null
  const comps = []

  sf.statements.forEach((st) => {
    if (ts.isVariableStatement(st)) {
      st.declarationList.declarations.forEach((d) => {
        if (d.name.getText() === 'styles' && d.initializer && d.initializer.getText().startsWith('StyleSheet.create(')) styleDecl = d
        if (/^[A-Z]/.test(d.name.getText()) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)) && ts.isBlock(d.initializer.body)) {
          comps.push(d.initializer.body)
        }
      })
    } else if (ts.isFunctionDeclaration(st) && st.name && /^[A-Z]/.test(st.name.text) && st.body) {
      comps.push(st.body)
    }
  })
  if (!styleDecl) return

  const mapNode = (node, tone) => {
    const used = { tone: false }
    const walk = (n) => {
      if (ts.isStringLiteral(n) && /^#[0-9a-fA-F]{3,8}$/.test(n.text)) {
        const name = ctxName(n)
        if (name && COLOR_PROP.test(name)) {
          const call = `tone('${name}', '${n.text}')`
          const isAttrInit = ts.isJsxAttribute(n.parent) && n.parent.initializer === n
          edits.push({ start: n.getStart(), end: n.getEnd(), text: isAttrInit ? `{${call}}` : call })
          used.tone = true
        }
      } else if (ts.isPropertyAccessExpression(n) && n.getText() === 'adminColors.primary') {
        const name = ctxName(n)
        if (name && TEXT_PROP.test(name)) edits.push({ start: n.getStart(), end: n.getEnd(), text: 'adminColors.primaryText' })
      }
      ts.forEachChild(n, walk)
    }
    walk(node)
    return used
  }

  // 1. StyleSheet -> factory
  const call = styleDecl.initializer
  edits.push({
    start: styleDecl.name.getStart(),
    end: call.arguments[0].getStart(),
    text: 'makeStyles = (tone: AdminTone, adminColors: AdminPalette) => StyleSheet.create(',
  })
  mapNode(call.arguments[0])

  // 2. components get the themed styles
  let hooked = 0
  comps.forEach((body) => {
    const text = body.getText()
    const usesStyles = /\bstyles\b/.test(text)
    const usesColors = /\badminColors\b/.test(text)
    const { tone } = mapNode(body)
    if (!usesStyles && !usesColors && !tone) return
    const parts = []
    if (usesColors) parts.push('colors: adminColors')
    if (tone) parts.push('tone')
    if (usesStyles) parts.push('styles')
    edits.push({ start: body.getStart() + 1, end: body.getStart() + 1, text: `\n  const { ${parts.join(', ')} } = useAdminTheme(makeStyles)\n` })
    hooked += 1
  })
  if (!hooked) fail(`${file}: no component found to attach the theme to`)

  edits.sort((a, b) => b.start - a.start)
  for (const e of edits) src = src.slice(0, e.start) + e.text + src.slice(e.end)
  src = addImports(src, ["import { useAdminTheme, type AdminPalette, type AdminTone } from '@/theme/admin-theme'"])
  out.set(file, src)
}
ADMIN_FILES.forEach(transformAdmin)

// AdminShell: shared static palette, toggle in the header
{
  const f = 'src/components/admin/AdminShell.tsx'
  let s = read(f)
  if (!s.includes('ThemeToggle')) {
    s = s.replace(/export const adminColors = \{[^}]*\}/, 'export const adminColors: AdminPalette = ADMIN_PALETTES.light')
    if (!s.includes('ADMIN_PALETTES.light')) fail('AdminShell: adminColors declaration not found')
    s = replaceOnce(s, '<View style={styles.headerSpacer} />', '<ThemeToggle surface="admin" />', 'AdminShell header spacer')
    s = s.replace(/brandText: \{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 \}/, "brandText: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingLeft: 36, paddingRight: 4 }")
    if (!s.includes('paddingLeft: 36')) fail('AdminShell: title padding not found')
    s = addImports(s, [
      "import { ThemeToggle } from '@/components/theme-toggle'",
      "import { ADMIN_PALETTES } from '@/theme/palettes'",
    ])
    out.set(f, s)
  }
}

// ============================================================ AUTH KIT
{
  const f = 'src/components/auth/auth-ui.tsx'
  let s = read(f)
  if (!s.includes('useAuthPalette')) {
    const a = s.indexOf('export const AUTH_COLORS')
    const b = s.indexOf('// Responsive sizing for small phones')
    if (a < 0 || b < 0) fail('auth-ui: palette block not found')
    s = s.slice(0, a) + 'export const AUTH_COLORS = AUTH_PALETTES.dark\n\n' + s.slice(b)

    s = replaceOnce(s, 'function createAuthStyles(width: number, height: number) {', 'function createAuthStyles(width: number, height: number, C: AuthPalette) {', 'createAuthStyles signature')
    const lit = [
      ["borderRadius: compact ? 17 : 19,\n      backgroundColor: '#E6F4ED',", "borderRadius: compact ? 17 : 19,\n      backgroundColor: C.brandTile,"],
      ["backgroundColor: 'rgba(255,255,255,0.05)',\n      borderRadius: compact ? 20 : 22,\n      padding: cardPad,\n      borderWidth: 1,\n      borderColor: 'rgba(255,255,255,0.12)',",
       "backgroundColor: C.cardBg,\n      borderRadius: compact ? 20 : 22,\n      padding: cardPad,\n      borderWidth: 1,\n      borderColor: C.cardBorder,\n      shadowColor: '#0C2A24',\n      shadowOpacity: C.cardShadowOpacity,\n      shadowRadius: 18,\n      shadowOffset: { width: 0, height: 8 },\n      elevation: C.cardElevation,"],
      ["statusSuccess: { backgroundColor: 'rgba(59,232,171,0.14)', borderColor: 'rgba(59,232,171,0.4)' }", "statusSuccess: { backgroundColor: C.statusOkBg, borderColor: C.okBorder }"],
      ["statusError: { backgroundColor: 'rgba(180,35,24,0.18)', borderColor: 'rgba(253,162,155,0.4)' }", "statusError: { backgroundColor: C.errBg, borderColor: C.errBorder }"],
      ["noticeError: { backgroundColor: 'rgba(180,35,24,0.18)', borderColor: 'rgba(253,162,155,0.4)' }", "noticeError: { backgroundColor: C.errBg, borderColor: C.errBorder }"],
      ["noticeSuccess: { backgroundColor: 'rgba(59,232,171,0.12)', borderColor: 'rgba(59,232,171,0.4)' }", "noticeSuccess: { backgroundColor: C.okBg, borderColor: C.okBorder }"],
      ["noticeTextSuccess: { color: '#BFF5E1' }", "noticeTextSuccess: { color: C.okText }"],
      ["backgroundColor: 'rgba(59,232,171,0.1)',\n      borderWidth: 1,\n      borderColor: 'rgba(59,232,171,0.32)',", "backgroundColor: C.infoBg,\n      borderWidth: 1,\n      borderColor: C.infoBorder,"],
      ["paddingRight: 8,\n      backgroundColor: 'rgba(255,255,255,0.06)',", "paddingRight: 8,\n      backgroundColor: C.fieldBg,"],
      ["inputFocused: { borderColor: C.mint, backgroundColor: 'rgba(255,255,255,0.1)' }", "inputFocused: { borderColor: C.focusBorder, backgroundColor: C.fieldFocusBg }"],
      ["borderColor: 'rgba(255,255,255,0.3)',\n      backgroundColor: 'rgba(255,255,255,0.06)',", "borderColor: C.checkBorder,\n      backgroundColor: C.checkBg,"],
      ["buttonSecondaryPressed: { backgroundColor: 'rgba(59,232,171,0.12)', borderColor: C.mint }", "buttonSecondaryPressed: { backgroundColor: C.secondaryPressedBg, borderColor: C.mint }"],
      ["legalBody: { ...text, color: '#B7CEC6',", "legalBody: { ...text, color: C.legalBody,"],
      ["    centerFill: {", "    themeToggle: { position: 'absolute', top: 10, right: 16, zIndex: 10 },\n    centerFill: {"],
    ]
    lit.forEach(([from, to], i) => { s = replaceOnce(s, from, to, `auth-ui literal #${i + 1}`) })

    // colour used inside components
    s = replaceOnce(s, "const AuthDensityContext = createContext(false)", "const AuthDensityContext = createContext(false)", 'ctx', 1)
    s = replaceOnce(s, "const { width, height } = useWindowDimensions()\n  const dense = useAuthDense()\n  return useMemo(() => {\n    const base = createAuthStyles(width, height)\n    return dense ? applyDense(base) : base\n  }, [width, height, dense])",
      "const { width, height } = useWindowDimensions()\n  const dense = useAuthDense()\n  const palette = useAuthPalette()\n  return useMemo(() => {\n    const base = createAuthStyles(width, height, palette)\n    return dense ? applyDense(base) : base\n  }, [width, height, dense, palette])", 'useAuthStyles')
    // AuthScreenBody
    s = replaceOnce(s, "function AuthScreenBody({ children, anchor }: { children: ReactNode; anchor: 'center' | 'top' }) {\n  const s = useAuthStyles()",
      "function AuthScreenBody({ children, anchor }: { children: ReactNode; anchor: 'center' | 'top' }) {\n  const s = useAuthStyles()\n  const p = useAuthPalette()", 'AuthScreenBody hook')
    s = replaceOnce(s, "<LinearGradient colors={['rgba(59,232,171,0.22)', 'rgba(59,232,171,0)']} style={s.glow} />",
      "<LinearGradient colors={[p.glowStart, p.glowEnd]} style={s.glow} />\n      <View style={s.themeToggle}>\n        <ThemeToggle surface=\"auth\" />\n      </View>", 'AuthScreenBody gradient')
    // AuthLoading
    s = replaceOnce(s, "export function AuthLoading({ text }: { text: string }) {\n  const s = useAuthStyles()", "export function AuthLoading({ text }: { text: string }) {\n  const s = useAuthStyles()\n  const p = useAuthPalette()", 'AuthLoading hook')
    s = replaceOnce(s, '<ActivityIndicator size="large" color={C.mint} />', '<ActivityIndicator size="large" color={p.mint} />', 'AuthLoading spinner')
    // AuthStatusIcon
    s = replaceOnce(s, "export function AuthStatusIcon({ tone }: { tone: 'success' | 'error' }) {\n  const s = useAuthStyles()", "export function AuthStatusIcon({ tone }: { tone: 'success' | 'error' }) {\n  const s = useAuthStyles()\n  const p = useAuthPalette()", 'AuthStatusIcon hook')
    s = replaceOnce(s, '{ color: success ? C.mint : C.error }', '{ color: success ? p.statusOk : p.error }', 'AuthStatusIcon glyph')
    // AuthTextField
    s = replaceOnce(s, "  const s = useAuthStyles()\n  const [focused, setFocused] = useState(false)", "  const s = useAuthStyles()\n  const p = useAuthPalette()\n  const [focused, setFocused] = useState(false)", 'AuthTextField hook')
    s = replaceOnce(s, "placeholderTextColor={C.placeholder}\n          selectionColor={C.mint}", "placeholderTextColor={p.placeholder}\n          selectionColor={p.focusBorder}", 'AuthTextField colours')
    // AuthButton
    s = replaceOnce(s, "  const s = useAuthStyles()\n  const primary = tone === 'primary'", "  const s = useAuthStyles()\n  const p = useAuthPalette()\n  const primary = tone === 'primary'", 'AuthButton hook')
    s = replaceOnce(s, "color={primary ? C.onMint : C.link}", "color={primary ? p.onMint : p.link}", 'AuthButton spinner')

    s = addImports(s, [
      "import { ThemeToggle } from '@/components/theme-toggle'",
      "import { useAuthPalette } from '@/theme/auth-theme'",
      "import { AUTH_PALETTES, type AuthPalette } from '@/theme/palettes'",
    ])
    if (/\bC\.[a-zA-Z]/.test(s.replace(/function createAuthStyles[\s\S]*?\nconst AuthDensityContext/, ''))) fail('auth-ui: a module-level C.* reference is left over')
    out.set(f, s)
  }
}

// ============================================================ LOGIN
{
  const f = 'src/app/(auth)/login.tsx'
  let s = read(f)
  if (!s.includes('useAuthPalette')) {
    const lit = [
      ["const styles = useMemo(() => createStyles(width, height), [width, height])", "const palette = useAuthPalette()\n  const styles = useMemo(() => createStyles(width, height, palette), [width, height, palette])"],
      ["colors={['rgba(59,232,171,0.22)', 'rgba(59,232,171,0)']}", "colors={[palette.glowStart, palette.glowEnd]}"],
      ['placeholderTextColor="#7F9A91"', 'placeholderTextColor={palette.placeholder}', 2],
      ['<ActivityIndicator color="#04211A" />', '<ActivityIndicator color={palette.onMint} />'],
      ["const MINT = '#3BE8AB'\nconst LINE = 'rgba(255,255,255,0.14)'\nconst INK = '#E8F3EF'\nconst MUTED = '#93AEA5'\nconst LINK = '#6FF0C2'\nconst ERROR = '#FDA29B'\n", ''],
      ['function createStyles(width: number, height: number) {', "function createStyles(width: number, height: number, P: AuthPalette) {\n  const MINT = P.mint\n  const LINE = P.line\n  const INK = P.ink\n  const MUTED = P.muted\n  const LINK = P.link\n  const ERROR = P.error"],
      ["backgroundColor: '#04120F',", 'backgroundColor: P.bg,'],
      ["backgroundColor: '#E6F4ED',", 'backgroundColor: P.brandTile,'],
      ["backgroundColor: 'rgba(255,255,255,0.05)',\n      borderRadius: compact ? 20 : 22,\n      padding: cardPad,\n      borderWidth: 1,\n      borderColor: 'rgba(255,255,255,0.12)',",
       "backgroundColor: P.cardBg,\n      borderRadius: compact ? 20 : 22,\n      padding: cardPad,\n      borderWidth: 1,\n      borderColor: P.cardBorder,\n      shadowColor: '#0C2A24',\n      shadowOpacity: P.cardShadowOpacity,\n      shadowRadius: 18,\n      shadowOffset: { width: 0, height: 8 },\n      elevation: P.cardElevation,"],
      ["backgroundColor: 'rgba(180,35,24,0.18)',\n      borderColor: 'rgba(253,162,155,0.4)',", "backgroundColor: P.errBg,\n      borderColor: P.errBorder,"],
      ["paddingRight: 8,\n      backgroundColor: 'rgba(255,255,255,0.06)',", "paddingRight: 8,\n      backgroundColor: P.fieldBg,"],
      ["inputFocused: {\n      borderColor: MINT,\n      backgroundColor: 'rgba(255,255,255,0.1)',", "inputFocused: {\n      borderColor: P.focusBorder,\n      backgroundColor: P.fieldFocusBg,"],
      ["backgroundColor: '#2FD196',", 'backgroundColor: P.mintPressed,'],
      ["color: '#04211A',", 'color: P.onMint,'],
      ["backgroundColor: 'rgba(59,232,171,0.12)',", 'backgroundColor: P.secondaryPressedBg,'],
      ["color: '#7F9A91',", 'color: P.placeholder,'],
      ["    glow: {", "    themeToggle: {\n      position: 'absolute',\n      top: 10,\n      right: 16,\n      zIndex: 10,\n    },\n    glow: {"],
      ['      />\n      <KeyboardAvoidingView', '      />\n      <View style={styles.themeToggle}>\n        <ThemeToggle surface="auth" />\n      </View>\n      <KeyboardAvoidingView'],
    ]
    lit.forEach(([from, to, n], i) => { s = replaceOnce(s, from, to, `login literal #${i + 1}`, n || 1) })
    s = addImports(s, [
      "import { ThemeToggle } from '@/components/theme-toggle'",
      "import { useAuthPalette } from '@/theme/auth-theme'",
      "import type { AuthPalette } from '@/theme/palettes'",
    ])
    out.set(f, s)
  }
}


// ============================================================ AUTH LAYOUT (loading screen)
{
  const f = 'src/app/(auth)/_layout.tsx'
  let s = read(f)
  if (!s.includes('useAuthPalette')) {
    s = replaceOnce(s, "  const pathname = usePathname()\n", "  const pathname = usePathname()\n  const palette = useAuthPalette()\n", 'auth layout hook')
    s = replaceOnce(s, '<View style={styles.container}>', '<View style={[styles.container, { backgroundColor: palette.bg }]}>', 'auth layout container')
    s = replaceOnce(s, 'color="#2563EB"', 'color={palette.mint}', 'auth layout spinner')
    s = addImports(s, ["import { useAuthPalette } from '@/theme/auth-theme'"])
    out.set(f, s)
  }
}


// ============================================================ TESTS that render admin screens in isolation
{
  const f = '__tests__/unit/adminMetricsScreens.test.tsx'
  if (fs.existsSync(f)) {
    let s = read(f)
    if (!s.includes("@/theme/admin-theme")) {
      const anchor = "jest.mock('@/context/AuthContext'"
      const at = s.indexOf(anchor)
      if (at < 0) fail('admin screens test: AuthContext mock not found')
      const eol = s.indexOf('\n', at)
      const mock = `

// The admin screens read the active theme; tests render them in light mode without the provider.
jest.mock('@/theme/admin-theme', () => ({
  useAdminTheme: (factory: (tone: unknown, colors: unknown) => unknown) => {
    const { ADMIN_PALETTES, adminTone } = require('@/theme/palettes')
    const colors = ADMIN_PALETTES.light
    const tone = adminTone('light')
    return { colors, tone, mode: 'light', styles: factory(tone, colors) }
  },
}))`
      s = s.slice(0, eol) + mock + s.slice(eol)
      out.set(f, s)
    }
  }
}

// ============================================================ write
const changed = [...out.keys()].filter((f) => out.get(f) !== fs.readFileSync(f, 'utf8'))
if (!changed.length) {
  console.log('Already applied. Nothing to do.')
  process.exit(0)
}
changed.forEach((f) => fs.writeFileSync(f, out.get(f)))
console.log(`Updated ${changed.length} file(s):`)
changed.forEach((f) => console.log('  ' + f))
console.log('Next: npx tsc --noEmit   then   npx expo start -c')
