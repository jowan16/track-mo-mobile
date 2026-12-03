import { AppIcon } from '@/components/AppIcon'
import { router } from 'expo-router'
import { LinearGradient } from 'expo-linear-gradient'
import { useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextStyle,
} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { SafeAreaView } from 'react-native-safe-area-context'

import { useAuth } from '@/context/AuthContext'
import { useAutoDismiss } from '@/hooks/useAutoDismiss'
import { supabase } from '@/services/supabase'

const LOCK_KEY = 'tmpk_login_lock'
const MAX_TRIES = 5
const LOCK_MINUTES = 1
const LOCK_MS = LOCK_MINUTES * 60 * 1000
const LOCK_TEXT = `Too many attempts. Please try again in ${LOCK_MINUTES} minute${LOCK_MINUTES > 1 ? 's' : ''}.`
const GENERIC_ERROR =
  'Incorrect email or password. If your email is verified, use Forgot password to regain access.'

type LoginLock = {
  tries?: number
  until?: number
}

async function readLock(): Promise<LoginLock> {
  try {
    const saved = await AsyncStorage.getItem(LOCK_KEY)
    return saved ? (JSON.parse(saved) as LoginLock) : {}
  } catch {
    return {}
  }
}

type Styles = ReturnType<typeof createStyles>

// Label + input shell + inline error, shared by the email and password fields.
function Field({
  label,
  error,
  focused,
  invalid = true,
  styles,
  children,
}: {
  label: string
  error: string
  focused: boolean
  invalid?: boolean
  styles: Styles
  children: ReactNode
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputContainer,
          focused ? styles.inputFocused : null,
          error && invalid ? styles.inputInvalid : null,
        ]}
      >
        {children}
      </View>
      {error ? (
        <Text style={styles.fieldError} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  )
}

export default function LoginScreen() {
  const { signIn } = useAuth()
  const { width, height } = useWindowDimensions()
  const styles = useMemo(() => createStyles(width, height), [width, height])

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [banner, setBanner] = useState('')
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [credentialError, setCredentialError] = useState(false)
  const [focused, setFocused] = useState<'email' | 'password' | null>(null)
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null)

  useAutoDismiss(banner, () => setBanner(''))
  useAutoDismiss(emailError, () => setEmailError(''))
  useAutoDismiss(passwordError, () => setPasswordError(''))

  const handleLogin = async () => {
    Keyboard.dismiss()
    setBanner('')
    setEmailError('')
    setPasswordError('')
    setCredentialError(false)

    const normalizedEmail = email.trim()

    let hasValidationError = false

    if (!normalizedEmail) {
      setEmailError('Please enter your email address.')
      hasValidationError = true
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setEmailError('Please enter a valid email address.')
      hasValidationError = true
    }

    if (!password.trim()) {
      setPasswordError('Please enter your password.')
      hasValidationError = true
    }

    if (hasValidationError || loading) return

    const lock = await readLock()
    if (lock.until && lock.until > Date.now()) {
      setBanner(LOCK_TEXT)
      return
    }

    setLoading(true)

    try {
      const profile = await signIn(normalizedEmail, password)

      if (profile.status !== 'active') {
        setBanner(
          profile.status === 'suspended'
            ? 'Your account has been suspended. Please contact the administrator for assistance.'
            : 'Your account is not active. Contact the administrator.',
        )
        return
      }

      if (profile.role !== 'user' && profile.role !== 'admin') {
        setBanner('Your account has an invalid role. Please contact the administrator.')
        return
      }

      await AsyncStorage.removeItem(LOCK_KEY)

      if (profile.role === 'admin') {
        router.replace('/(admin)')
        return
      }

      // Decide the first user destination from the saved category selections.
      // Do this here, after sign-in, so the login flow does not race the root redirect.
      const { data: selectedCategories, error: categoryError } = await supabase
        .from('user_categories')
        .select('category_id')
        .eq('user_id', profile.id)
        .limit(1)

      if (categoryError) throw categoryError

      router.replace(
        selectedCategories && selectedCategories.length > 0
          ? '/(user)'
          : '/(user)/category-dashboard',
      )
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Something went wrong. Please try again.'

      if (/email not confirmed|email_not_confirmed|verify your email/i.test(message)) {
        setBanner('Please verify your email before logging in. Choose Verify email to enter your code.')
        return
      }

      if (
        message.toLowerCase().includes('suspended') ||
        message.toLowerCase().includes('not active')
      ) {
        setBanner(
          message.toLowerCase().includes('suspended')
            ? 'Your account has been suspended. Please contact the administrator for assistance.'
            : 'Your account is not active. Contact the administrator.',
        )
        return
      }

      if (message.toLowerCase().includes('invalid role')) {
        setBanner('Your account has an invalid role. Please contact the administrator.')
        return
      }

      if (message.toLowerCase().includes('unable to verify your account')) {
        setBanner('Unable to verify your account information. Please contact the administrator.')
        return
      }

      // Only a confirmed credential rejection counts toward the local
      // convenience lock. Network/profile/category failures do not.
      if (/invalid login credentials|invalid_credentials|invalid password|wrong password/i.test(message)) {
        const latestLock = await readLock()
        const tries = (latestLock.tries ?? 0) + 1

        if (tries >= MAX_TRIES) {
          await AsyncStorage.setItem(
            LOCK_KEY,
            JSON.stringify({
              tries: 0,
              until: Date.now() + LOCK_MS,
            }),
          )
          setBanner(LOCK_TEXT)
        } else {
          await AsyncStorage.setItem(
            LOCK_KEY,
            JSON.stringify({
              tries,
              until: 0,
            }),
          )
          setPasswordError(GENERIC_ERROR + ` ${MAX_TRIES - tries} attempts left.`)
          setCredentialError(true)
        }
      } else {
        setBanner('Unable to log in right now. Please check your connection and try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <LinearGradient
        colors={['rgba(59,232,171,0.22)', 'rgba(59,232,171,0)']}
        style={styles.glow}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="always"
        nestedScrollEnabled
      >
        <View style={styles.brand}>
          <View style={styles.brandIcon}>
            <Image source={require('../../../assets/images/trackmo-mark.png')} style={styles.brandLogo} resizeMode="contain" accessibilityLabel="Track Mo logo" />
          </View>
          <Text style={styles.brandName}>Track Mo, Pake Ko!</Text>
          <Text style={styles.brandTagline}>Your money. Your control.</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.headingBlock}>
            <Text style={styles.heading} accessibilityRole="header">Welcome back</Text>
            <Text style={styles.description}>
              Log in to continue to Track Mo, Pake Ko!
            </Text>
          </View>

          {banner ? (
            <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="assertive">
              <Text style={styles.bannerText}>{banner}</Text>
            </View>
          ) : null}

          <Field label="Email" error={emailError} focused={focused === 'email'} styles={styles}>
            <AppIcon name="mail" color={MUTED} size={18} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor="#7F9A91"
              value={email}
              onChangeText={(value) => {
                setEmail(value)
                setEmailError('')
                setPasswordError('')
                setCredentialError(false)
                setBanner('')
              }}
              keyboardType="email-address"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
              returnKeyType="next"
              onFocus={() => setFocused('email')}
              onBlur={() => setFocused(null)}
              onSubmitEditing={() => passwordRef.current?.focus()}
              submitBehavior="submit"
            />
          </Field>

          <Field
            label="Password"
            error={passwordError}
            focused={focused === 'password'}
            invalid={!credentialError}
            styles={styles}
          >
            <AppIcon name="lock" color={MUTED} size={18} style={styles.inputIcon} />
            <TextInput
              ref={passwordRef}
              style={styles.input}
              placeholder="Enter your password"
              placeholderTextColor="#7F9A91"
              value={password}
              onChangeText={(value) => {
                setPassword(value)
                setPasswordError('')
                setBanner('')
              }}
              secureTextEntry={!showPassword}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
              returnKeyType="done"
              onFocus={() => setFocused('password')}
              onBlur={() => setFocused(null)}
              onSubmitEditing={handleLogin}
            />
            <Pressable
              style={styles.showButton}
              onPress={() => setShowPassword((previous) => !previous)}
              disabled={loading}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              <Text style={styles.showPassword}>{showPassword ? 'Hide' : 'Show'}</Text>
            </Pressable>
          </Field>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <Pressable
              style={styles.forgotContainer}
              onPress={() => {
                Keyboard.dismiss()
                router.navigate('/(auth)/forgot-password')
              }}
              hitSlop={8}
              accessibilityRole="link"
              accessibilityLabel="Forgot password"
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                Keyboard.dismiss()
                const address = email.trim().toLowerCase()
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
                  setEmailError('Enter your registration email above to verify it.')
                  return
                }
                router.push({
                  pathname: '/(auth)/verify-email',
                  params: { email: address },
                })
              }}
              hitSlop={8}
              accessibilityRole="link"
              accessibilityLabel="Verify email with a code"
              style={styles.forgotContainer}
            >
              <Text style={styles.forgotText}>Verify email</Text>
            </Pressable>
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.loginButton,
              pressed && styles.pressedButton,
              loading && styles.disabledButton,
            ]}
            onPress={handleLogin}
            disabled={loading}
            accessibilityRole="button"
            accessibilityState={{ busy: loading, disabled: loading }}
          >
            {loading ? <ActivityIndicator color="#04211A" /> : null}
            <Text style={styles.loginButtonText}>{loading ? 'Logging in…' : 'Log in'}</Text>
          </Pressable>

          <View style={styles.dividerRow}>
            <View style={styles.divider} />
            <Text style={styles.dividerText}>New to Track Mo?</Text>
            <View style={styles.divider} />
          </View>

          <Pressable
            style={({ pressed }) => [styles.createButton, pressed && styles.pressedCreate]}
            onPress={() => {
              Keyboard.dismiss()
              router.navigate('/(auth)/register')
            }}
            accessibilityRole="link"
            accessibilityLabel="Create an account"
          >
            <Text style={styles.createButtonText}>Create an account</Text>
          </Pressable>
        </View>

        <Text style={styles.footer}>
          Track your expenses. Manage your budget. Stay in control.
        </Text>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const MINT = '#3BE8AB'
const LINE = 'rgba(255,255,255,0.14)'
const INK = '#E8F3EF'
const MUTED = '#93AEA5'
const LINK = '#6FF0C2'
const ERROR = '#FDA29B'

// Responsive sizing for small phones, regular phones, and tablets.
// Typography follows the original login page: the platform system font
// (Roboto on Android, SF on iOS) with bold/extra-bold weights and no custom letter spacing.
function createStyles(width: number, height: number) {
  const compact = width < 360 || height < 680
  const tablet = width >= 600

  const pageX = tablet ? 32 : compact ? 16 : 20
  const cardPad = tablet ? 32 : compact ? 20 : 24
  const fieldH = compact ? 50 : 52
  const text: TextStyle = Platform.OS === 'android' ? { includeFontPadding: false } : {}

  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: '#04120F',
    },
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

    // Brand
    brand: {
      alignItems: 'center',
      marginBottom: compact ? 20 : 26,
    },
    brandIcon: {
      width: compact ? 60 : 68,
      height: compact ? 60 : 68,
      borderRadius: compact ? 17 : 19,
      backgroundColor: '#E6F4ED',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 12,
      shadowColor: MINT,
      shadowOpacity: 0.35,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 0 },
      elevation: 8,
    },
    brandLogo: {
      width: compact ? 52 : 60,
      height: compact ? 52 : 60,
    },
    brandName: {
      ...text,
      color: INK,
      fontSize: tablet ? 26 : compact ? 21 : 23,
      fontWeight: '800',
      textAlign: 'center',
    },
    brandTagline: {
      ...text,
      color: MUTED,
      fontSize: 13,
      marginTop: 6,
      textAlign: 'center',
    },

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
    headingBlock: {
      alignItems: 'center',
      marginBottom: compact ? 20 : 24,
    },
    heading: {
      ...text,
      color: INK,
      fontSize: tablet ? 26 : compact ? 21 : 22,
      fontWeight: '800',
      textAlign: 'center',
    },
    description: {
      ...text,
      color: MUTED,
      fontSize: 13,
      marginTop: 4,
      lineHeight: 19,
      textAlign: 'center',
    },
    banner: {
      backgroundColor: 'rgba(180,35,24,0.18)',
      borderColor: 'rgba(253,162,155,0.4)',
      borderWidth: 1,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 18,
    },
    bannerText: {
      ...text,
      color: ERROR,
      fontSize: 13,
      lineHeight: 19,
    },

    // Fields
    field: {
      marginBottom: 16,
    },
    label: {
      ...text,
      color: INK,
      fontSize: 13,
      fontWeight: '700',
      marginBottom: 7,
    },
    inputContainer: {
      height: fieldH,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1.5,
      borderColor: LINE,
      borderRadius: 14,
      paddingLeft: 14,
      paddingRight: 8,
      backgroundColor: 'rgba(255,255,255,0.06)',
    },
    inputFocused: {
      borderColor: MINT,
      backgroundColor: 'rgba(255,255,255,0.1)',
    },
    inputInvalid: {
      borderColor: ERROR,
    },
    inputIcon: {
      marginRight: 10,
    },
    input: {
      flex: 1,
      height: '100%',
      color: INK,
      fontSize: 15,
      paddingRight: 6,
    },
    showButton: {
      minWidth: 52,
      minHeight: 44,
      paddingHorizontal: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    showPassword: {
      ...text,
      color: LINK,
      fontSize: 13,
      fontWeight: '700',
    },
    fieldError: {
      ...text,
      color: ERROR,
      fontSize: 12,
      lineHeight: 17,
      marginTop: 6,
      marginLeft: 2,
    },
    forgotContainer: {
      alignSelf: 'flex-end',
      minHeight: 44,
      paddingHorizontal: 4,
      justifyContent: 'center',
      marginBottom: 8,
    },
    forgotText: {
      ...text,
      color: LINK,
      fontSize: 13,
      fontWeight: '700',
    },

    // Buttons
    loginButton: {
      height: 54,
      borderRadius: 14,
      flexDirection: 'row',
      gap: 10,
      backgroundColor: MINT,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: MINT,
      shadowOpacity: 0.5,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    pressedButton: {
      backgroundColor: '#2FD196',
    },
    disabledButton: {
      opacity: 0.8,
    },
    loginButtonText: {
      ...text,
      color: '#04211A',
      fontSize: 15,
      fontWeight: '800',
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: compact ? 20 : 24,
      marginBottom: 16,
    },
    divider: {
      flex: 1,
      height: 1,
      backgroundColor: LINE,
    },
    dividerText: {
      ...text,
      color: MUTED,
      fontSize: 12,
    },
    createButton: {
      minHeight: 50,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: LINE,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressedCreate: {
      backgroundColor: 'rgba(59,232,171,0.12)',
      borderColor: MINT,
    },
    createButtonText: {
      ...text,
      color: LINK,
      fontSize: 14,
      fontWeight: '700',
    },
    footer: {
      ...text,
      color: '#7F9A91',
      fontSize: 11,
      lineHeight: 17,
      textAlign: 'center',
      marginTop: compact ? 20 : 22,
      paddingHorizontal: 12,
      maxWidth: 440,
      alignSelf: 'center',
    },
  })
}
