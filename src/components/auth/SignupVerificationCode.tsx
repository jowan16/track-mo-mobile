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
import { isValidVerificationCode, normalizeVerificationCode } from '@/utils/verificationCode'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Props = {
  initialEmail?: string
  resendSerial?: number
  onVerified: () => void
}

/**
 * Enter a sign-up email OTP directly in the app. Unlike app deep links,
 * this works in Expo Go as well as development and production builds.
 *
 * The Supabase "Confirm signup" template MUST include {{ .Token }}.
 * Actual OTP length is configured by the hosted Supabase Auth server.
 */
export function SignupVerificationCode({ initialEmail = '', resendSerial = 0, onVerified }: Props) {
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState('')

  // A resent email contains a new code. Clear the previous attempt so it
  // cannot be submitted accidentally after requesting another email.
  useEffect(() => {
    setCode('')
    setError('')
  }, [resendSerial])

  const verify = async () => {
    if (verifying) return
    const address = initialEmail.trim().toLowerCase()
    const token = code.trim()

    if (!EMAIL_PATTERN.test(address)) {
      setError('Return to Login, enter your email address, and select Verify email again.')
      return
    }
    // The hosted Supabase server currently sends some 8-digit codes.
    // Accept both supported lengths while hosted Auth is set to six digits.
    if (!isValidVerificationCode(token)) {
      setError('Enter the complete 6- or 8-digit code from your latest email.')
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
      <Text style={styles.label}>Verification code</Text>
      <TextInput
        style={styles.input}
        value={code}
        onChangeText={(value) => {
          setCode(normalizeVerificationCode(value))
          setError('')
        }}
        placeholder="Enter verification code"
        placeholderTextColor="#93AEA5"
        keyboardType="number-pad"
        maxLength={8}
        editable={!verifying}
        autoComplete="one-time-code"
        accessibilityLabel="Email verification code"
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
