import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { useState } from 'react'
import { useWindowDimensions } from 'react-native'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { supabase } from '@/services/supabase'
import { SafeAreaView } from 'react-native-safe-area-context'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const AUTH_REDIRECT_URL = 'trackmomobile://verify-email'

export default function RegisterScreen() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [loading, setLoading] = useState(false)
  const [banner, setBanner] = useState('')
  const [successEmail, setSuccessEmail] = useState('')
  const [resending, setResending] = useState(false)
  const [resendFeedback, setResendFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const { width, height } = useWindowDimensions()
  const compact = width < 360 || height < 680
  const tablet = width >= 600

  const handleRegister = async () => {
    if (loading) return

    const nextErrors: Record<string, string> = {}
    const normalizedName = fullName.trim()
    const normalizedEmail = email.trim()

    if (!normalizedName) nextErrors.fullName = 'Enter your name.'
    else if (normalizedName.length > 60) nextErrors.fullName = 'Name is too long (60 characters max).'

    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      nextErrors.email = 'Enter a valid email address.'
    }

    const passwordMessage =
      'Password must be at least 8 characters and include a letter and a number.'
    if (
      password.length < 8 ||
      !/[A-Za-z]/.test(password) ||
      !/\d/.test(password)
    ) {
      nextErrors.password = passwordMessage
    }

    if (!confirmPassword || password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.'
    }

    if (!acceptedTerms) {
      nextErrors.terms = 'You must accept the terms to continue.'
    }

    setErrors(nextErrors)
    setBanner('')

    if (Object.keys(nextErrors).length > 0) return

    try {
      setLoading(true)

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: { full_name: normalizedName },
          emailRedirectTo: AUTH_REDIRECT_URL,
        },
      })

      if (error) {
        if (/registered|exists/i.test(error.message)) {
          setErrors({ email: 'This email is already registered. Log in instead.' })
          return
        }
        setBanner(error.message)
        return
      }

      if (data.user && data.user.identities?.length === 0) {
        setErrors({ email: 'This email is already registered. Log in instead.' })
        return
      }

      // Registration must always return the user to the login screen.
      // Supabase may create a session immediately when email confirmation is disabled.
      if (data.session) {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) throw signOutError
      }

      setSuccessEmail(normalizedEmail)
    } catch {
      setBanner('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleResendVerification = async () => {
    if (resending || !successEmail) return

    setResending(true)
    setResendFeedback(null)

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: successEmail,
        options: {
          emailRedirectTo: AUTH_REDIRECT_URL,
        },
      })

      if (error) throw error

      setResendFeedback({
        type: 'success',
        message: 'A new verification link has been sent. Please check your inbox and spam folder.',
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to resend the verification email. Please try again.'
      const errorCode =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code ?? '')
          : ''
      setResendFeedback({
        type: 'error',
        message: /already confirmed|already verified|email_confirmed|user_already_exists/i.test(`${errorCode} ${message}`)
          ? 'This email address has already been verified. You can log in to your account.'
          : /email address not authorized|email_address_not_authorized/i.test(`${errorCode} ${message}`)
            ? 'Supabase default email service only sends to authorized project team addresses. Configure custom SMTP (for example, Brevo) to send verification emails to other addresses.'
            : /rate limit|too many requests|over_email_send_rate_limit|429/i.test(`${errorCode} ${message}`)
              ? 'A verification email was requested recently. Please wait at least 60 seconds before trying again.'
              : /smtp|email provider|mail send|failed to send/i.test(message)
                ? 'The email service could not send the verification message. Check the configured SMTP provider and its delivery logs.'
                : 'Unable to resend the verification email. Please try again later.',
      })
    } finally {
      setResending(false)
    }
  }

  if (successEmail) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <LinearGradient colors={['rgba(59,232,171,0.22)', 'rgba(59,232,171,0)']} style={styles.glow} />
        <ScrollView
          contentContainerStyle={styles.successScrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.brand, { marginBottom: compact ? 18 : 24 }]}>
            <View style={[styles.brandIcon, { width: compact ? 60 : 68, height: compact ? 60 : 68, borderRadius: compact ? 17 : 19 }]}>
              <Image source={require('../../../assets/images/trackmo-mark.png')} style={[styles.brandLogo, { width: compact ? 52 : 60, height: compact ? 52 : 60 }]} resizeMode="contain" accessibilityLabel="Track Mo logo" />
            </View>
            <Text style={styles.brandName}>Track Mo, Pake Ko!</Text>
            <Text style={styles.brandTagline}>Your money. Your control.</Text>
          </View>
          <View style={styles.successCard}>
            <View style={styles.successIcon}>
              <Text style={styles.successCheck}>✓</Text>
            </View>
            <Text style={styles.successEyebrow}>YOU’RE ALMOST THERE</Text>
            <Text style={styles.successTitle}>Account Created Successfully!</Text>
            <Text style={styles.successMessage}>
              Please verify your email address to activate your account. Open the message we sent and tap its verification link before logging in.
            </Text>
            <View style={styles.emailNotice}>
              <Text style={styles.emailNoticeLabel}>VERIFICATION EMAIL SENT TO</Text>
              <Text style={styles.emailNoticeAddress}>{successEmail}</Text>
            </View>
            {resendFeedback ? (
              <View
                style={[
                  styles.feedbackBanner,
                  resendFeedback.type === 'success'
                    ? styles.feedbackSuccess
                    : styles.feedbackError,
                ]}
                accessibilityRole="alert"
              >
                <Text
                  style={[
                    styles.feedbackText,
                    resendFeedback.type === 'success'
                      ? styles.feedbackSuccessText
                      : styles.feedbackErrorText,
                  ]}
                >
                  {resendFeedback.message}
                </Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.resendButton, resending && styles.disabledButton]}
              onPress={handleResendVerification}
              disabled={resending}
              accessibilityRole="button"
            >
              {resending ? (
                <ActivityIndicator color="#6FF0C2" />
              ) : (
                <Text style={styles.resendButtonText}>Resend Verification Email</Text>
              )}
            </Pressable>

            <Pressable
              style={styles.backToLoginButton}
              onPress={() => router.replace('/(auth)/login')}
              accessibilityRole="button"
              hitSlop={4}
            >
              <Text style={styles.backToLoginButtonText}>Back to Login</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <LinearGradient colors={['rgba(59,232,171,0.22)', 'rgba(59,232,171,0)']} style={styles.glow} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        contentContainerStyle={[styles.scrollContent, {
          paddingHorizontal: tablet ? 32 : compact ? 16 : 20,
          paddingVertical: compact ? 16 : 28,
          justifyContent: height >= 760 ? 'center' : 'flex-start',
        }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={false}
      >
        <View style={[styles.brand, { marginBottom: compact ? 18 : 24 }]}>
          <View style={[styles.brandIcon, { width: compact ? 60 : 68, height: compact ? 60 : 68, borderRadius: compact ? 17 : 19 }]}>
            <Image source={require('../../../assets/images/trackmo-mark.png')} style={[styles.brandLogo, { width: compact ? 52 : 60, height: compact ? 52 : 60 }]} resizeMode="contain" accessibilityLabel="Track Mo logo" />
          </View>
          <Text style={styles.brandName}>Track Mo, Pake Ko!</Text>
          <Text style={styles.brandTagline}>Your money. Your control.</Text>
        </View>

        <View style={[styles.card, {
          maxWidth: tablet ? 520 : 460,
          paddingHorizontal: tablet ? 32 : compact ? 20 : 24,
          paddingVertical: compact ? 22 : 26,
        }]}>
          <View style={styles.headingBlock}>
            <Text style={styles.title}>Create account</Text>
            <Text style={styles.description}>
              Create a free account to record expenses, set budgets and see simple reports.
            </Text>
          </View>

          {banner ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Text style={styles.errorBannerText}>{banner}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>Full name</Text>
          <TextInput
            style={[styles.input, errors.fullName ? styles.inputInvalid : null]}
            value={fullName}
            onChangeText={(value) => {
              setFullName(value)
              setErrors((previous) => ({ ...previous, fullName: '' }))
            }}
            placeholder="Enter your full name"
            placeholderTextColor="#7F9A91"
            selectionColor="#6FF0C2"
            autoComplete="name"
            autoCapitalize="words"
            editable={!loading}
            maxLength={60}
          />
          {errors.fullName ? <Text style={styles.fieldError}>{errors.fullName}</Text> : null}

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={[styles.input, errors.email ? styles.inputInvalid : null]}
            value={email}
            onChangeText={(value) => {
              setEmail(value)
              setErrors((previous) => ({ ...previous, email: '' }))
            }}
            placeholder="you@example.com"
            placeholderTextColor="#7F9A91"
            selectionColor="#6FF0C2"
            keyboardType="email-address"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!loading}
          />
          {errors.email ? <Text style={styles.fieldError}>{errors.email}</Text> : null}

          <Text style={styles.label}>Password</Text>
          <View style={[styles.passwordContainer, errors.password ? styles.inputInvalid : null]}>
            <TextInput
              style={styles.passwordInput}
              value={password}
              onChangeText={(value) => {
                setPassword(value)
                setErrors((previous) => ({ ...previous, password: '' }))
              }}
              placeholder="At least 8 characters, with a letter and number"
              placeholderTextColor="#7F9A91"
              selectionColor="#6FF0C2"
              secureTextEntry={!showPassword}
              // Prevent Android/iOS password autofill from inserting different
              // generated values into the two confirmation fields.
              autoComplete="off"
              importantForAutofill="no"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
            />
            <Pressable
              onPress={() => setShowPassword((previous) => !previous)}
              disabled={loading}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              <Text style={styles.showPassword}>{showPassword ? 'Hide' : 'Show'}</Text>
            </Pressable>
          </View>
          {errors.password ? <Text style={styles.fieldError}>{errors.password}</Text> : null}
          <Text style={styles.hint}>At least 8 characters, including a letter and a number.</Text>

          <Text style={styles.label}>Confirm password</Text>
          <View style={[styles.passwordContainer, errors.confirmPassword ? styles.inputInvalid : null]}>
            <TextInput
              style={styles.passwordInput}
              value={confirmPassword}
              onChangeText={(value) => {
                setConfirmPassword(value)
                setErrors((previous) => ({ ...previous, confirmPassword: '' }))
              }}
              placeholder="Re-enter your password"
              placeholderTextColor="#7F9A91"
              selectionColor="#6FF0C2"
              secureTextEntry={!showConfirmPassword}
              // Prevent Android/iOS password autofill from inserting different
              // generated values into the two confirmation fields.
              autoComplete="off"
              importantForAutofill="no"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
            />
            <Pressable
              onPress={() => setShowConfirmPassword((previous) => !previous)}
              disabled={loading}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'}
            >
              <Text style={styles.showPassword}>{showConfirmPassword ? 'Hide' : 'Show'}</Text>
            </Pressable>
          </View>
          {errors.confirmPassword ? <Text style={styles.fieldError}>{errors.confirmPassword}</Text> : null}

          <View style={styles.termsRow}>
            <Pressable
              onPress={() => {
                setAcceptedTerms((previous) => !previous)
                setErrors((previous) => ({ ...previous, terms: '' }))
              }}
              disabled={loading}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: acceptedTerms }}
              style={[styles.checkbox, acceptedTerms && styles.checkboxChecked]}
            >
              {acceptedTerms ? <Text style={styles.checkmark}>✓</Text> : null}
            </Pressable>
            <Text style={styles.termsText}>
              I agree to the{' '}
              <Text
                style={styles.termsEmphasis}
                onPress={() => router.push('/(auth)/terms')}
                suppressHighlighting={false}
              >
                Terms
              </Text>
              {' '}and{' '}
              <Text
                style={styles.termsEmphasis}
                onPress={() => router.push('/(auth)/privacy-policy')}
                suppressHighlighting={false}
              >
                Privacy Policy
              </Text>
              .
            </Text>
          </View>
          {errors.terms ? <Text style={styles.fieldError}>{errors.terms}</Text> : null}

          <Pressable
            style={[styles.button, loading && styles.disabledButton]}
            onPress={handleRegister}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#E8F3EF" />
            ) : (
              <Text style={styles.buttonText}>Sign up</Text>
            )}
          </Pressable>

          <View style={styles.loginRow}>
            <Text style={styles.loginPrompt}>Already have an account? </Text>
            <Pressable
              onPress={() => router.replace('/(auth)/login')}
              disabled={loading}
            >
              <Text style={styles.loginLink}>Log in</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#04120F' },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 340, pointerEvents: 'none' },
  successScrollContent: {
    flexGrow: 1, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 28,
  },
  successCard: {
    width: '100%', maxWidth: 460, alignSelf: 'center', backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 24, paddingHorizontal: 24, paddingVertical: 28,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center',
    shadowColor: '#000000', shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12, shadowRadius: 18, elevation: 5,
  },
  successIcon: {
    width: 68, height: 68, borderRadius: 34, backgroundColor: '#DCFCE7',
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  successCheck: { color: '#15803D', fontSize: 38, fontWeight: '800' },
  successEyebrow: { color: '#3BE8AB', fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 8 },
  successTitle: { color: '#E8F3EF', fontSize: 22, lineHeight: 29, fontWeight: '800', textAlign: 'center' },
  successMessage: { color: '#93AEA5', fontSize: 14, lineHeight: 22, textAlign: 'center', marginTop: 10 },
  emailNotice: {
    width: '100%', backgroundColor: 'rgba(59,232,171,0.10)', borderWidth: 1, borderColor: 'rgba(59,232,171,0.3)',
    borderRadius: 13, paddingHorizontal: 14, paddingVertical: 15, marginTop: 20,
  },
  emailNoticeLabel: { color: '#6FF0C2', fontSize: 10, fontWeight: '800', letterSpacing: 0.7, textAlign: 'center' },
  emailNoticeAddress: { color: '#6FF0C2', fontSize: 14, fontWeight: '800', textAlign: 'center', marginTop: 7 },
  feedbackBanner: { width: '100%', borderRadius: 11, padding: 12, marginTop: 16, borderWidth: 1 },
  feedbackSuccess: { backgroundColor: 'rgba(59,232,171,0.10)', borderColor: 'rgba(59,232,171,0.3)' },
  feedbackError: { backgroundColor: 'rgba(180,35,24,0.18)', borderColor: 'rgba(253,162,155,0.4)' },
  feedbackText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  feedbackSuccessText: { color: '#6FF0C2' },
  feedbackErrorText: { color: '#FDA29B' },
  resendButton: {
    width: '100%', minHeight: 48, borderRadius: 11, borderWidth: 1.5,
    borderColor: '#3BE8AB', backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center',
    justifyContent: 'center', marginTop: 18, paddingHorizontal: 12, paddingVertical: 12,
  },
  resendButtonText: { color: '#6FF0C2', fontSize: 14, fontWeight: '800', textAlign: 'center' },
  backToLoginButton: {
    width: '100%', minHeight: 50, borderRadius: 12,
    backgroundColor: '#3BE8AB', alignItems: 'center', justifyContent: 'center',
    marginTop: 12, paddingHorizontal: 18, paddingVertical: 13,
    shadowColor: '#064E3B', shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16, shadowRadius: 6, elevation: 3,
  },
  backToLoginButtonText: {
    color: '#04211A', fontSize: 15, fontWeight: '800',
    letterSpacing: 0.2, textAlign: 'center',
  },
  // Keep the form top-anchored when the keyboard resizes the screen.
  // Vertical centering here made the content jump while entering passwords.
  scrollContent: { flexGrow: 1, paddingHorizontal: 20, paddingVertical: 28 },
  brand: { alignItems: 'center', marginBottom: 24 },
  brandIcon: { width: 68, height: 68, borderRadius: 19, backgroundColor: '#E6F4ED', alignItems: 'center', justifyContent: 'center', marginBottom: 12, shadowColor: '#3BE8AB', shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  brandLogo: { width: 60, height: 60 },
  brandName: { color: '#E8F3EF', fontSize: 23, fontWeight: '800', textAlign: 'center' },
  brandTagline: { color: '#93AEA5', fontSize: 13, marginTop: 6, textAlign: 'center' },
  card: {
    width: '100%', maxWidth: 460, alignSelf: 'center', backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 22, padding: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  headingBlock: { alignItems: 'center', marginBottom: 22 },
  logo: { fontSize: 22, fontWeight: '800', color: '#6FF0C2', marginBottom: 18 },
  title: { fontSize: 23, fontWeight: '800', color: '#E8F3EF', textAlign: 'center' },
  description: { fontSize: 13, color: '#93AEA5', lineHeight: 20, marginTop: 7, textAlign: 'center' },
  errorBanner: { backgroundColor: 'rgba(180,35,24,0.18)', borderColor: 'rgba(253,162,155,0.4)', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 18 },
  errorBannerText: { color: '#FDA29B', fontSize: 13, lineHeight: 19 },
  label: { color: '#E8F3EF', fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: { height: 52, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.14)', borderRadius: 14, paddingHorizontal: 14, fontSize: 14, color: '#E8F3EF', marginBottom: 14 },
  inputInvalid: { borderColor: '#FDA29B' },
  passwordContainer: { height: 52, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.14)', borderRadius: 14, paddingHorizontal: 14, marginBottom: 8 },
  passwordInput: { flex: 1, height: '100%', color: '#E8F3EF', fontSize: 14, backgroundColor: 'transparent' },
  showPassword: { color: '#6FF0C2', fontSize: 13, fontWeight: '700', paddingLeft: 10 },
  fieldError: { color: '#FDA29B', fontSize: 12, marginTop: -8, marginBottom: 11 },
  hint: { color: '#93AEA5', fontSize: 11, lineHeight: 17, marginBottom: 16 },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 8, marginBottom: 12 },
  checkbox: { width: 20, height: 20, borderWidth: 1, borderColor: '#7F9A91', borderRadius: 5, marginRight: 10, marginTop: 1, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: '#3BE8AB', borderColor: '#3BE8AB' },
  checkmark: { color: '#E8F3EF', fontSize: 13, fontWeight: '800' },
  termsText: { flex: 1, color: '#93AEA5', fontSize: 12, lineHeight: 19 },
  termsEmphasis: { color: '#6FF0C2', fontWeight: '700', textDecorationLine: 'underline' },
  button: { height: 54, borderRadius: 14, backgroundColor: '#3BE8AB', alignItems: 'center', justifyContent: 'center', marginTop: 10, shadowColor: '#3BE8AB', shadowOpacity: 0.28, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  disabledButton: { opacity: 0.7 },
  buttonText: {
    color: '#04211A', fontSize: 15, fontWeight: '800' },
  loginRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', marginTop: 18 },
  loginPrompt: { color: '#93AEA5', fontSize: 13 },
  loginLink: { color: '#6FF0C2', fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
})
