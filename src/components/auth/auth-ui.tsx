import { LinearGradient } from 'expo-linear-gradient'
import {
  createContext,
  forwardRef,
  useContext,
  useMemo,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react'
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

/**
 * Shared UI kit for every authentication screen.
 * The design mirrors the Login screen (Midnight look): dark background with a mint glow,
 * glass card, mint accents, and the platform system font with bold/extra-bold weights.
 */

export const AUTH_COLORS = {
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
}

const C = AUTH_COLORS

// Responsive sizing for small phones, regular phones, and tablets.
function createAuthStyles(width: number, height: number) {
  const compact = width < 360 || height < 680
  const tablet = width >= 600

  const pageX = tablet ? 32 : compact ? 16 : 20
  const cardPad = tablet ? 32 : compact ? 20 : 24
  const fieldH = compact ? 50 : 52
  const text: TextStyle = Platform.OS === 'android' ? { includeFontPadding: false } : {}

  return StyleSheet.create({
    flex: { flex: 1 },
    container: { flex: 1, backgroundColor: C.bg },
    glow: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 340,
      pointerEvents: 'none',
    },
    scrollContent: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: pageX,
      paddingVertical: compact ? 20 : 32,
    },
    scrollTop: { justifyContent: 'flex-start' },
    centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
    loadingText: { ...text, color: C.muted, fontSize: 14 },

    // Brand
    brand: { alignItems: 'center', marginBottom: compact ? 20 : 26 },
    brandIcon: {
      width: compact ? 60 : 68,
      height: compact ? 60 : 68,
      borderRadius: compact ? 17 : 19,
      backgroundColor: '#E6F4ED',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 12,
      shadowColor: C.mint,
      shadowOpacity: 0.35,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 0 },
      elevation: 8,
    },
    brandLogo: { width: compact ? 52 : 60, height: compact ? 52 : 60 },
    brandName: {
      ...text,
      color: C.ink,
      fontSize: tablet ? 26 : compact ? 21 : 23,
      fontWeight: '800',
      textAlign: 'center',
    },
    brandTagline: { ...text, color: C.muted, fontSize: 13, marginTop: 6, textAlign: 'center' },

    // Card
    card: {
      position: 'relative',
      zIndex: 2,
      width: '100%',
      maxWidth: tablet ? 520 : 460,
      alignSelf: 'center',
      backgroundColor: 'rgba(255,255,255,0.05)',
      borderRadius: compact ? 20 : 22,
      padding: cardPad,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
    },
    cardWide: { maxWidth: 720 },

    // Headings
    headingBlock: { alignItems: 'center', marginBottom: compact ? 20 : 24 },
    headingBlockLeft: { alignItems: 'flex-start' },
    textLeft: { textAlign: 'left' },
    eyebrow: {
      ...text,
      color: C.link,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1.2,
      textAlign: 'center',
      marginBottom: 8,
    },
    heading: {
      ...text,
      color: C.ink,
      fontSize: tablet ? 26 : compact ? 21 : 22,
      lineHeight: tablet ? 33 : compact ? 28 : 29,
      fontWeight: '800',
      textAlign: 'center',
    },
    description: {
      ...text,
      color: C.muted,
      fontSize: 13,
      marginTop: 6,
      lineHeight: 19,
      textAlign: 'center',
    },
    sectionTitle: { ...text, color: C.ink, fontSize: 14, fontWeight: '700', marginBottom: 12 },

    // Status icon
    statusIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignSelf: 'center',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      marginBottom: 18,
    },
    statusSuccess: { backgroundColor: 'rgba(59,232,171,0.14)', borderColor: 'rgba(59,232,171,0.4)' },
    statusError: { backgroundColor: 'rgba(180,35,24,0.18)', borderColor: 'rgba(253,162,155,0.4)' },
    statusGlyph: { ...text, fontSize: 30, fontWeight: '800' },

    // Notices
    notice: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 18 },
    noticeError: { backgroundColor: 'rgba(180,35,24,0.18)', borderColor: 'rgba(253,162,155,0.4)' },
    noticeSuccess: { backgroundColor: 'rgba(59,232,171,0.12)', borderColor: 'rgba(59,232,171,0.4)' },
    noticeTitle: { ...text, fontSize: 14, fontWeight: '800', marginBottom: 4 },
    noticeText: { ...text, fontSize: 13, lineHeight: 19 },
    noticeTextError: { color: C.error },
    noticeTextSuccess: { color: '#BFF5E1' },
    noticeTitleSuccess: { color: C.link },
    infoBox: {
      width: '100%',
      backgroundColor: 'rgba(59,232,171,0.1)',
      borderWidth: 1,
      borderColor: 'rgba(59,232,171,0.32)',
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 14,
      marginBottom: 18,
    },
    infoLabel: { ...text, color: C.link, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, textAlign: 'center' },
    infoValue: { ...text, color: C.ink, fontSize: 14, fontWeight: '800', textAlign: 'center', marginTop: 6 },

    // Fields
    field: { marginBottom: 16 },
    label: { ...text, color: C.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
    inputContainer: {
      height: fieldH,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1.5,
      borderColor: C.line,
      borderRadius: 14,
      paddingLeft: 14,
      paddingRight: 8,
      backgroundColor: 'rgba(255,255,255,0.06)',
    },
    inputFocused: { borderColor: C.mint, backgroundColor: 'rgba(255,255,255,0.1)' },
    inputInvalid: { borderColor: C.error },
    inputIcon: { ...text, color: C.muted, fontSize: 17, width: 28 },
    inputIconBox: { width: 28, justifyContent: 'center' },
    personIcon: { alignItems: 'center' },
    personHead: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: C.muted },
    personBody: { width: 14, height: 7, marginTop: 1.5, borderTopLeftRadius: 7, borderTopRightRadius: 7, borderWidth: 1.5, borderBottomWidth: 0, borderColor: C.muted },
    input: { flex: 1, height: '100%', color: C.ink, fontSize: 15, paddingRight: 6 },
    showButton: { minWidth: 52, minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
    showText: { ...text, color: C.link, fontSize: 13, fontWeight: '700' },
    fieldError: { ...text, color: C.error, fontSize: 12, lineHeight: 17, marginTop: 6, marginLeft: 2 },
    fieldHint: { ...text, color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 6, marginLeft: 2 },
    fieldHintSuccess: { color: C.link, fontWeight: '700' },

    // Checkbox
    checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    checkbox: {
      width: 22,
      height: 22,
      marginTop: 0,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: 'rgba(255,255,255,0.3)',
      backgroundColor: 'rgba(255,255,255,0.06)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkboxChecked: { backgroundColor: C.mint, borderColor: C.mint },
    checkboxInvalid: { borderColor: C.error },
    checkmark: { ...text, color: C.onMint, fontSize: 14, fontWeight: '800' },
    checkText: { ...text, flex: 1, flexShrink: 1, color: C.muted, fontSize: 13, lineHeight: 22 },
    inlineLink: { color: C.link, fontWeight: '700', textDecorationLine: 'underline' },

    // Buttons and links
    button: {
      height: 54,
      borderRadius: 14,
      flexDirection: 'row',
      gap: 10,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 16,
    },
    buttonPrimary: {
      backgroundColor: C.mint,
      shadowColor: C.mint,
      shadowOpacity: 0.5,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    buttonPrimaryPressed: { backgroundColor: C.mintPressed },
    buttonSecondary: { minHeight: 50, height: undefined, borderWidth: 1.5, borderColor: C.line, paddingVertical: 12 },
    buttonSecondaryPressed: { backgroundColor: 'rgba(59,232,171,0.12)', borderColor: C.mint },
    buttonDisabled: { opacity: 0.8 },
    buttonTextPrimary: { ...text, color: C.onMint, fontSize: 15, fontWeight: '800', textAlign: 'center' },
    buttonTextSecondary: { ...text, color: C.link, fontSize: 14, fontWeight: '700', textAlign: 'center' },
    textLink: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingRight: 8 },
    textLinkText: { ...text, color: C.link, fontSize: 13, fontWeight: '700' },
    dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: compact ? 20 : 24, marginBottom: 16 },
    divider: { flex: 1, height: 1, backgroundColor: C.line },
    dividerText: { ...text, color: C.muted, fontSize: 12 },
    footer: {
      ...text,
      color: C.placeholder,
      fontSize: 11,
      lineHeight: 17,
      textAlign: 'center',
      marginTop: compact ? 20 : 22,
      paddingHorizontal: 12,
      maxWidth: 440,
      alignSelf: 'center',
    },

    // Legal pages
    legalSection: { marginBottom: 20 },
    legalTitle: { ...text, color: C.ink, fontSize: 16, fontWeight: '700', marginBottom: 6 },
    legalBody: { ...text, color: '#B7CEC6', fontSize: 14, lineHeight: 22 },
    legalUpdated: { ...text, color: C.muted, fontSize: 12, marginTop: 6 },
  })
}

const AuthDensityContext = createContext(false)

// Tighter spacing used by long forms (Create Account) so they fit on one phone screen.
// Component sizes (logo, fonts, icons) stay identical to Login.
const DENSE: Record<string, TextStyle> = {
  scrollContent: { paddingVertical: 4 },
  brand: { marginBottom: 8 },
  card: { paddingVertical: 14 },
  headingBlock: { marginBottom: 8 },
  notice: { marginBottom: 8 },
  field: { marginBottom: 6 },
  label: { marginBottom: 5 },
  inputContainer: { height: 48 },
  fieldError: { marginTop: 3 },
  fieldHint: { marginTop: 3 },
  button: { height: 50 },
  buttonSecondary: { minHeight: 44, paddingVertical: 8 },
  dividerRow: { marginTop: 8, marginBottom: 8 },
  footer: { marginTop: 8 },
}

type AuthStyles = ReturnType<typeof createAuthStyles>

function applyDense(base: AuthStyles): AuthStyles {
  const source = base as unknown as Record<string, StyleProp<TextStyle>>
  const merged: Record<string, StyleProp<TextStyle>> = { ...source }
  for (const key of Object.keys(DENSE)) {
    merged[key] = StyleSheet.flatten([source[key], DENSE[key]])
  }
  return merged as unknown as AuthStyles
}

// Dense mode only applies on short phone screens; tall phones, tablets and desktop match Login.
function useAuthDense() {
  const { width, height } = useWindowDimensions()
  const dense = useContext(AuthDensityContext)
  return dense && width < 600 && height < 900
}

export function useAuthStyles() {
  const { width, height } = useWindowDimensions()
  const dense = useAuthDense()
  return useMemo(() => {
    const base = createAuthStyles(width, height)
    return dense ? applyDense(base) : base
  }, [width, height, dense])
}

// Screen shell: background, glow, keyboard handling and scrolling.
// `dense` tightens spacing so a whole form can fit on one phone screen.
export function AuthScreen({
  children,
  anchor = 'center',
  dense = false,
}: {
  children: ReactNode
  anchor?: 'center' | 'top'
  dense?: boolean
}) {
  return (
    <AuthDensityContext.Provider value={dense}>
      <AuthScreenBody anchor={anchor}>{children}</AuthScreenBody>
    </AuthDensityContext.Provider>
  )
}

function AuthScreenBody({ children, anchor }: { children: ReactNode; anchor: 'center' | 'top' }) {
  const s = useAuthStyles()
  return (
    <SafeAreaView style={s.container} edges={['top', 'bottom']}>
      <LinearGradient colors={['rgba(59,232,171,0.22)', 'rgba(59,232,171,0)']} style={s.glow} />
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[s.scrollContent, anchor === 'top' ? s.scrollTop : null]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

export function AuthLoading({ text }: { text: string }) {
  const s = useAuthStyles()
  return (
    <SafeAreaView style={s.container} edges={['top', 'bottom']}>
      <View style={s.centerFill}>
        <ActivityIndicator size="large" color={C.mint} />
        <Text style={s.loadingText}>{text}</Text>
      </View>
    </SafeAreaView>
  )
}

export function AuthBrand({ tagline = 'Your money. Your control.' }: { tagline?: string }) {
  const s = useAuthStyles()
  return (
    <View style={s.brand}>
      <View style={s.brandIcon}>
        <Image
          source={require('../../../assets/images/trackmo-mark.png')}
          style={s.brandLogo}
          resizeMode="contain"
          accessibilityLabel="Track Mo logo"
        />
      </View>
      <Text style={s.brandName}>Track Mo, Pake Ko!</Text>
      <Text style={s.brandTagline}>{tagline}</Text>
    </View>
  )
}

export function AuthCard({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const s = useAuthStyles()
  return <View style={[s.card, wide ? s.cardWide : null]}>{children}</View>
}

export function AuthHeading({
  eyebrow,
  title,
  description,
  align = 'center',
  collapsibleDescription = false,
}: {
  eyebrow?: string
  title: string
  description?: string
  align?: 'center' | 'left'
  // On dense layouts with short screens, drop the optional intro sentence to save space.
  collapsibleDescription?: boolean
}) {
  const s = useAuthStyles()
  const dense = useAuthDense()
  const { height } = useWindowDimensions()
  const left = align === 'left'
  const showDescription = Boolean(description) && !(dense && collapsibleDescription && height < 860)
  return (
    <View style={[s.headingBlock, left ? s.headingBlockLeft : null]}>
      {eyebrow ? <Text style={[s.eyebrow, left ? s.textLeft : null]}>{eyebrow}</Text> : null}
      <Text style={[s.heading, left ? s.textLeft : null]} accessibilityRole="header">
        {title}
      </Text>
      {showDescription ? <Text style={[s.description, left ? s.textLeft : null]}>{description}</Text> : null}
    </View>
  )
}

export function AuthSectionTitle({ children }: { children: ReactNode }) {
  const s = useAuthStyles()
  return <Text style={s.sectionTitle}>{children}</Text>
}

export function AuthStatusIcon({ tone }: { tone: 'success' | 'error' }) {
  const s = useAuthStyles()
  const success = tone === 'success'
  return (
    <View style={[s.statusIcon, success ? s.statusSuccess : s.statusError]} accessible={false}>
      <Text style={[s.statusGlyph, { color: success ? C.mint : C.error }]}>{success ? '✓' : '!'}</Text>
    </View>
  )
}

export function AuthNotice({
  tone = 'error',
  title,
  children,
  action,
}: {
  tone?: 'error' | 'success'
  title?: string
  children: ReactNode
  action?: ReactNode
}) {
  const s = useAuthStyles()
  const success = tone === 'success'
  return (
    <View
      style={[s.notice, success ? s.noticeSuccess : s.noticeError]}
      accessibilityRole="alert"
      accessibilityLiveRegion={success ? 'polite' : 'assertive'}
    >
      {title ? <Text style={[s.noticeTitle, success ? s.noticeTitleSuccess : s.noticeTextError]}>{title}</Text> : null}
      <Text style={[s.noticeText, success ? s.noticeTextSuccess : s.noticeTextError]}>{children}</Text>
      {action}
    </View>
  )
}

export function AuthInfoBox({ label, value }: { label: string; value: string }) {
  const s = useAuthStyles()
  return (
    <View style={s.infoBox}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue}>{value}</Text>
    </View>
  )
}

// Simple person outline for the Full Name field (matches the muted style of the other field icons).
export function AuthPersonIcon() {
  const s = useAuthStyles()
  return (
    <View style={s.personIcon}>
      <View style={s.personHead} />
      <View style={s.personBody} />
    </View>
  )
}

type AuthTextFieldProps = TextInputProps & {
  label: string
  icon?: ReactNode
  error?: string
  hint?: string
  hintTone?: 'default' | 'success'
  // Adds the Show/Hide toggle and keeps the text hidden until the user reveals it.
  secure?: boolean
}

export const AuthTextField = forwardRef<ComponentRef<typeof TextInput>, AuthTextFieldProps>(function AuthTextField(
  { label, icon, error, hint, hintTone = 'default', secure, onFocus, onBlur, editable, ...rest },
  ref,
) {
  const s = useAuthStyles()
  const [focused, setFocused] = useState(false)
  const [visible, setVisible] = useState(false)

  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.inputContainer, focused ? s.inputFocused : null, error ? s.inputInvalid : null]}>
        {typeof icon === 'string' ? (
          <Text style={s.inputIcon}>{icon}</Text>
        ) : icon ? (
          <View style={s.inputIconBox}>{icon}</View>
        ) : null}
        <TextInput
          placeholderTextColor={C.placeholder}
          selectionColor={C.mint}
          {...rest}
          ref={ref}
          style={s.input}
          editable={editable}
          secureTextEntry={secure ? !visible : rest.secureTextEntry}
          onFocus={(event) => {
            setFocused(true)
            onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            onBlur?.(event)
          }}
        />
        {secure ? (
          <Pressable
            style={s.showButton}
            onPress={() => setVisible((previous) => !previous)}
            disabled={editable === false}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          >
            <Text style={s.showText}>{visible ? 'Hide' : 'Show'}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={s.fieldError} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {hint ? <Text style={[s.fieldHint, hintTone === 'success' ? s.fieldHintSuccess : null]}>{hint}</Text> : null}
    </View>
  )
})

export function AuthCheckbox({
  checked,
  onToggle,
  disabled,
  error,
  children,
}: {
  checked: boolean
  onToggle: () => void
  disabled?: boolean
  error?: string
  children: ReactNode
}) {
  const s = useAuthStyles()
  return (
    <View style={s.field}>
      <View style={s.checkRow}>
        <Pressable
          onPress={onToggle}
          disabled={disabled}
          hitSlop={12}
          accessibilityRole="checkbox"
          accessibilityState={{ checked, disabled }}
          style={[s.checkbox, checked ? s.checkboxChecked : null, error ? s.checkboxInvalid : null]}
        >
          {checked ? <Text style={s.checkmark}>✓</Text> : null}
        </Pressable>
        <Text style={s.checkText}>{children}</Text>
      </View>
      {error ? <Text style={s.fieldError}>{error}</Text> : null}
    </View>
  )
}

export function AuthInlineLink({ onPress, children }: { onPress: () => void; children: ReactNode }) {
  const s = useAuthStyles()
  return (
    <Text style={s.inlineLink} onPress={onPress} accessibilityRole="link">
      {children}
    </Text>
  )
}

export function AuthButton({
  title,
  loadingTitle,
  loading,
  disabled,
  tone = 'primary',
  topGap = 0,
  onPress,
}: {
  title: string
  loadingTitle?: string
  loading?: boolean
  disabled?: boolean
  tone?: 'primary' | 'secondary'
  topGap?: number
  onPress: () => void
}) {
  const s = useAuthStyles()
  const primary = tone === 'primary'
  const inactive = Boolean(disabled || loading)
  return (
    <Pressable
      style={({ pressed }) => [
        s.button,
        primary ? s.buttonPrimary : s.buttonSecondary,
        pressed ? (primary ? s.buttonPrimaryPressed : s.buttonSecondaryPressed) : null,
        inactive ? s.buttonDisabled : null,
        { marginTop: topGap },
      ]}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ busy: Boolean(loading), disabled: inactive }}
    >
      {loading ? <ActivityIndicator color={primary ? C.onMint : C.link} /> : null}
      <Text style={primary ? s.buttonTextPrimary : s.buttonTextSecondary}>
        {loading && loadingTitle ? loadingTitle : title}
      </Text>
    </Pressable>
  )
}

export function AuthTextLink({
  title,
  onPress,
  disabled,
}: {
  title: string
  onPress: () => void
  disabled?: boolean
}) {
  const s = useAuthStyles()
  return (
    <Pressable style={s.textLink} onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="link">
      <Text style={s.textLinkText}>{title}</Text>
    </Pressable>
  )
}

export function AuthDivider({ label }: { label: string }) {
  const s = useAuthStyles()
  return (
    <View style={s.dividerRow}>
      <View style={s.divider} />
      <Text style={s.dividerText}>{label}</Text>
      <View style={s.divider} />
    </View>
  )
}

export function AuthFooter({ collapsible = false }: { collapsible?: boolean }) {
  const s = useAuthStyles()
  const dense = useAuthDense()
  const { height } = useWindowDimensions()
  // On dense, short phone screens the decorative tagline is dropped to keep the form on one screen.
  if (collapsible && dense && height < 860) return null
  return <Text style={s.footer}>Track your expenses. Manage your budget. Stay in control.</Text>
}

// Shared layout for the Terms and Privacy Policy pages.
export function AuthLegalPage({
  title,
  updated,
  sections,
  backLabel,
  onBack,
}: {
  title: string
  updated: string
  sections: { title: string; body: string }[]
  backLabel: string
  onBack: () => void
}) {
  const s = useAuthStyles()
  return (
    <AuthScreen anchor="top">
      <AuthBrand />
      <AuthCard wide>
        <View style={s.headingBlock}>
          <Text style={[s.heading, s.textLeft]} accessibilityRole="header">
            {title}
          </Text>
          <Text style={[s.legalUpdated, s.textLeft]}>{updated}</Text>
        </View>
        {sections.map((section) => (
          <View key={section.title} style={s.legalSection}>
            <Text style={s.legalTitle}>{section.title}</Text>
            <Text style={s.legalBody}>{section.body}</Text>
          </View>
        ))}
        <AuthButton tone="secondary" title={backLabel} onPress={onBack} topGap={4} />
      </AuthCard>
      <AuthFooter />
    </AuthScreen>
  )
}
