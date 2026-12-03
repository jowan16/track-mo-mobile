import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { supabase } from '@/services/supabase'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Props = {
  initialEmail?: string
  onEmailChange?: (email: string) => void
  resendSerial?: number
  onVerified: () => void
}

/**
 * Enter a sign-up email OTP directly in the app. Unlike app deep links,
 * this works in Expo Go as well as development and production builds.
 *
 * The Supabase "Confirm signup" template MUST include {{ .Token }} for
 * the six-digit code to be present in the email.
 */
export function SignupVerificationCode({ initialEmail = '', onEmailChange, resendSerial = 0, onVerified }: Props) {
  const [email, setEmail] = useState(initialEmail)
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState('')
  const needsEmailInput = !EMAIL_PATTERN.test(initialEmail.trim().toLowerCase())

  useEffect(() => {
    setEmail(initialEmail)
  }, [initialEmail])

  // A resent email contains a new code. Clear the previous attempt so it
  // cannot be submitted accidentally after requesting another email.
  useEffect(() => {
    setCode('')
    setError('')
  }, [resendSerial])

  const verify = async () => {
    if (verifying) return
    const address = email.trim().toLowerCase()
    const token = code.trim()

    if (!EMAIL_PATTERN.test(address)) {
      setError('Enter the email address you used to register.')
      return
    }
    if (!/^\d{6}$/.test(token)) {
      setError('Enter the six-digit code from your verification email.')
      return
    }

    setVerifying(true)
    setError('')
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: address,
        token,
        type: 'email',
      })
      if (verifyError) throw verifyError

      // Registration verification should send the user to Login, not
      // silently leave them signed in with an unexpected session.
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
      if (signOutError) {
        console.warn('Email confirmed, but local sign-out failed:', signOutError.message)
      }

      setCode('')
      onVerified()
    } catch (err) {
      const message = err instanceof Error ? err.message.toLowerCase() : ''
      const codeValue = err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? '').toLowerCase()
        : ''
      const details = codeValue + ' ' + message
      setError(
        /network|fetch|timeout|connection/.test(details)
          ? 'Could not reach the verification service. Check your internet connection and try again.'
          : /rate.?limit|too many requests|429/.test(details)
            ? 'Too many attempts. Please try again later.'
            : /expired|otp_expired|already.?used|token.?not.?found/.test(details)
              ? 'This code has expired or was already used. Try logging in first, or request a new code.'
              : 'This code was not accepted. Check the latest email and try again, or request a new code.',
      )
    } finally {
      setVerifying(false)
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Verify with a code</Text>
      <Text style={styles.description}>
        Enter the six-digit code from your confirmation email. This also works when an email link cannot open the app.
      </Text>
      {needsEmailInput ? (
        <>
          <Text style={styles.label}>Email address</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={(value) => {
              setEmail(value)
              onEmailChange?.(value)
              setError('')
            }}
            placeholder="you@example.com"
            placeholderTextColor="#93AEA5"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            editable={!verifying}
            accessibilityLabel="Registration email address"
          />
        </>
      ) : null}
      <Text style={styles.label}>Verification code</Text>
      <TextInput
        style={styles.input}
        value={code}
        onChangeText={(value) => {
          setCode(value.replace(/\D/g, '').slice(0, 6))
          setError('')
        }}
        placeholder="6-digit code"
        placeholderTextColor="#93AEA5"
        keyboardType="number-pad"
        maxLength={6}
        editable={!verifying}
        autoComplete="one-time-code"
        accessibilityLabel="Six digit email verification code"
      />
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">{error}</Text>
      ) : null}
      <Pressable
        onPress={() => void verify()}
        disabled={verifying}
        accessibilityRole="button"
        accessibilityState={{ disabled: verifying, busy: verifying }}
        style={[styles.button, verifying && styles.disabled]}
      >
        {verifying ? <ActivityIndicator color="#08231C" /> : (
          <Text style={styles.buttonText}>Verify email</Text>
        )}
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    marginTop: 18, marginBottom: 4, padding: 15, borderRadius: 14,
    backgroundColor: 'rgba(59,232,171,0.06)', borderWidth: 1,
    borderColor: 'rgba(59,232,171,0.20)',
  },
  title: { color: '#E8F3EF', fontWeight: '800', fontSize: 16 },
  description: { color: '#A4BFB6', fontSize: 12.5, lineHeight: 19, marginTop: 6, marginBottom: 9 },
  label: { color: '#E8F3EF', fontWeight: '700', fontSize: 12, marginTop: 12, marginBottom: 7 },
  input: {
    color: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.07)',
    borderColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderRadius: 10,
    minHeight: 48, paddingHorizontal: 14, fontSize: 15,
  },
  error: { color: '#FDA29B', fontSize: 12.5, marginTop: 9, lineHeight: 18 },
  button: {
    backgroundColor: '#3BE8AB', borderRadius: 10, minHeight: 46, marginTop: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  disabled: { opacity: 0.65 },
  buttonText: { color: '#08231C', fontWeight: '800', fontSize: 14 },
})
