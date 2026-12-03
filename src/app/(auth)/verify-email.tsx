import { AppIcon } from '@/components/AppIcon'
import { LinearGradient } from 'expo-linear-gradient'
import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { useAutoDismiss } from '@/hooks/useAutoDismiss'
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
  View,
} from 'react-native'

import { supabase } from '@/services/supabase'
import { SignupVerificationCode } from '@/components/auth/SignupVerificationCode'
import { SafeAreaView } from 'react-native-safe-area-context'

const AUTH_REDIRECT_URL = 'trackmomobile://verify-email'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type VerificationErrorType =
  | 'invalid'
  | 'expired'
  | 'already-used'
  | 'missing'
  | 'verification'

const ERROR_CONTENT: Record<VerificationErrorType, { title: string; message: string }> = {
  invalid: {
    title: 'Invalid Verification Link',
    message: 'This verification link is invalid. Please request a new verification email.',
  },
  expired: {
    title: 'Verification Link Expired',
    message: 'Your verification link has expired. Please request a new verification email.',
  },
  'already-used': {
    title: 'Verification Link Already Used',
    message: 'This verification link has already been used. If you already verified your email, you can log in. Otherwise, request a new verification email.',
  },
  missing: {
    title: 'Verification Token Missing',
    message: 'The verification link is missing a valid token. Please request a new verification email.',
  },
  verification: {
    title: 'Verification Failed',
    message: "We couldn't verify your email address. Please try again.",
  },
}

export default function VerifyEmailScreen() {
  const { status, errorType, email: initialEmail } = useLocalSearchParams<{
    status?: string
    errorType?: string
    email?: string
  }>()
  const [email, setEmail] = useState(initialEmail ?? '')
  const [resending, setResending] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  useAutoDismiss(feedback, () => setFeedback(null))

  const isSuccess = status === 'success'
  const errorContent = useMemo(() => {
    const key = (errorType ?? 'verification') as VerificationErrorType
    return ERROR_CONTENT[key] ?? ERROR_CONTENT.verification
  }, [errorType])

  const handleResend = async () => {
    const normalizedEmail = email.trim().toLowerCase()
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setFeedback({ type: 'error', message: 'Enter a valid email address to request a new verification link.' })
      return
    }

    setResending(true)
    setFeedback(null)

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: normalizedEmail,
        options: { emailRedirectTo: AUTH_REDIRECT_URL },
      })
      if (error) throw error

      setFeedback({
        type: 'success',
        message: 'If this account still needs verification, a new email has been requested. Check your inbox and spam folder.',
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      const code = error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : ''
      const combined = `${code} ${message}`.toLowerCase()

      const friendlyMessage = /already confirmed|already verified|email_confirmed|user_already_exists/.test(combined)
        ? 'This email address may already be verified. Try logging in.'
        : /rate limit|too many requests|over_email_send_rate_limit|429/.test(combined)
          ? 'A verification email was requested recently. Please wait at least 60 seconds before trying again.'
          : /email address not authorized|email_address_not_authorized/.test(combined)
            ? 'The email provider is not authorized to send to this address. Check your Supabase SMTP configuration.'
            : /smtp|email provider|mail send|failed to send/.test(combined)
              ? 'The email service could not send the message. Please try again later.'
              : 'Unable to request a new verification email. Please check the address and try again.'

      setFeedback({ type: 'error', message: friendlyMessage })
    } finally {
      setResending(false)
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <LinearGradient colors={['rgba(59,232,171,0.22)', 'rgba(59,232,171,0)']} style={styles.glow} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brand}>
          <View style={styles.brandIcon}>
            <Image source={require('../../../assets/images/trackmo-mark.png')} style={styles.brandLogo} resizeMode="contain" accessibilityLabel="Track Mo logo" />
          </View>
          <Text style={styles.brandName}>Track Mo, Pake Ko!</Text>
          <Text style={styles.brandTagline}>Your money. Your control.</Text>
        </View>

        <View style={styles.card}>
          <View style={[styles.statusIcon, isSuccess ? styles.successIcon : styles.errorIcon]}>
            <AppIcon name={isSuccess ? "check" : "error"} color={isSuccess ? styles.successIconText.color : styles.errorIconText.color} size={28} />
          </View>

          <Text style={styles.eyebrow}>{isSuccess ? 'EMAIL VERIFICATION COMPLETE' : 'EMAIL VERIFICATION'}</Text>
          <Text style={styles.title}>
            {isSuccess ? 'Your Email Has Been Successfully Verified!' : status === 'error' ? errorContent.title : 'Confirm your email'}
          </Text>
          <Text style={styles.message}>
            {isSuccess
              ? 'Your email address is now verified. You can log in with your account.'
              : status === 'error'
                ? errorContent.message
                : 'Enter the six-digit code from your confirmation email. You can also request a new email below.'}
          </Text>

          {!isSuccess ? (
            <SignupVerificationCode
              initialEmail={initialEmail ?? ''}
              onVerified={() => router.replace('/(auth)/verify-email?status=success' as never)}
            />
          ) : null}

          {!isSuccess ? (
            <View style={styles.resendSection}>
              <Text style={styles.resendTitle}>Need another verification link?</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={(value) => {
                  setEmail(value)
                  setFeedback(null)
                }}
                placeholder="Enter your email address"
                placeholderTextColor="#7F9A91"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                editable={!resending}
              />
              {feedback ? (
                <View style={[styles.feedback, feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError]} accessibilityRole="alert">
                  <Text style={[styles.feedbackText, feedback.type === 'success' ? styles.feedbackSuccessText : styles.feedbackErrorText]}>
                    {feedback.message}
                  </Text>
                </View>
              ) : null}
              <Pressable
                style={[styles.resendButton, resending && styles.disabledButton]}
                onPress={handleResend}
                disabled={resending}
                accessibilityRole="button"
              >
                {resending
                  ? <ActivityIndicator color="#6FF0C2" />
                  : <Text style={styles.resendButtonText}>Resend Verification Email</Text>}
              </Pressable>
            </View>
          ) : null}

          <Pressable
            style={styles.loginButton}
            onPress={() => router.replace('/(auth)/login')}
            accessibilityRole="button"
          >
            <Text style={styles.loginButtonText}>Back to Login</Text>
          </Pressable>
        </View>

        <Text style={styles.footer}>Track your expenses. Manage your budget. Stay in control.</Text>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#04120F' },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 340, pointerEvents: 'none' },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 32,
  },
  brand: { alignItems: 'center', marginBottom: 24 },
  brandIcon: { width: 68, height: 68, borderRadius: 19, backgroundColor: '#E6F4ED', alignItems: 'center', justifyContent: 'center', marginBottom: 12, shadowColor: '#3BE8AB', shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  brandLogo: { width: 60, height: 60 },
  brandName: { color: '#E8F3EF', fontSize: 23, fontWeight: '800', textAlign: 'center' },
  brandTagline: { color: '#93AEA5', fontSize: 13, marginTop: 6, textAlign: 'center' },
  card: {
    width: '100%', maxWidth: 460, alignSelf: 'center', backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 22, padding: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
  },
  statusIcon: {
    width: 72, height: 72, borderRadius: 36, alignItems: 'center',
    justifyContent: 'center', marginBottom: 18,
  },
  successIcon: { backgroundColor: 'rgba(59,232,171,0.14)', borderWidth: 1, borderColor: 'rgba(59,232,171,0.35)' },
  errorIcon: { backgroundColor: 'rgba(180,35,24,0.18)', borderWidth: 1, borderColor: 'rgba(253,162,155,0.4)' },
  successIconText: { color: '#6FF0C2' },
  errorIconText: { color: '#FDA29B' },
  eyebrow: {
    color: '#3BE8AB', fontSize: 10, fontWeight: '800',
    letterSpacing: 1.4, textAlign: 'center', marginBottom: 8,
  },
  title: { color: '#E8F3EF', fontSize: 22, lineHeight: 29, fontWeight: '800', textAlign: 'center' },
  message: { color: '#93AEA5', fontSize: 14, lineHeight: 22, textAlign: 'center', marginTop: 10 },
  resendSection: { width: '100%', marginTop: 24 },
  resendTitle: { color: '#E8F3EF', fontSize: 13, fontWeight: '700', marginBottom: 9 },
  input: {
    width: '100%', height: 48, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 10, paddingHorizontal: 12, color: '#E8F3EF', fontSize: 14,
  },
  feedback: { borderWidth: 1, borderRadius: 10, padding: 11, marginTop: 12 },
  feedbackSuccess: { backgroundColor: 'rgba(59,232,171,0.10)', borderColor: 'rgba(59,232,171,0.3)' },
  feedbackError: { backgroundColor: 'rgba(180,35,24,0.18)', borderColor: 'rgba(253,162,155,0.4)' },
  feedbackText: { fontSize: 12, lineHeight: 18 },
  feedbackSuccessText: { color: '#6FF0C2' },
  feedbackErrorText: { color: '#FDA29B' },
  resendButton: {
    minHeight: 48, borderRadius: 10, borderWidth: 1.5, borderColor: '#3BE8AB',
    alignItems: 'center', justifyContent: 'center', marginTop: 12, padding: 12,
  },
  resendButtonText: { color: '#6FF0C2', fontSize: 13, fontWeight: '800' },
  disabledButton: { opacity: 0.65 },
  loginButton: {
    width: '100%', minHeight: 50, borderRadius: 11, backgroundColor: '#3BE8AB',
    alignItems: 'center', justifyContent: 'center', marginTop: 22, padding: 13,
  },
  loginButtonText: {
    color: '#04211A', fontSize: 15, fontWeight: '800' },
  footer: { color: '#A8BDB4', fontSize: 11, textAlign: 'center', marginTop: 22, lineHeight: 17 },
})
