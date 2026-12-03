import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { supabase } from '@/services/supabase'
import { isValidVerificationCode, normalizeVerificationCode } from '@/utils/verificationCode'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Props = {
  initialEmail: string
  resendSerial?: number
  onVerified: () => void
}

/** Code-only form: the email is supplied by registration or Login, never re-entered here. */
export function SignupVerificationCode({ initialEmail, resendSerial = 0, onVerified }: Props) {
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setCode('')
    setError('')
  }, [resendSerial])

  const verify = async () => {
    if (verifying) return

    const email = initialEmail.trim().toLowerCase()
    const token = code.trim()
    if (!EMAIL_PATTERN.test(email)) {
      setError('Return to Login and enter your registered email before verifying.')
      return
    }
    if (!isValidVerificationCode(token)) {
      setError('Enter the complete code from your latest email.')
      return
    }

    setVerifying(true)
    setError('')
    try {
      // Supabase uses 'email' for signup email OTP verification.
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'email',
      })
      if (verifyError) throw verifyError

      if (!data.user?.email_confirmed_at) {
        throw new Error('Email confirmation was not completed.')
      }

      // Confirmation isn't a silent login; always show the Login screen.
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
      if (signOutError) {
        console.warn('Email confirmed but the temporary session could not be cleared.')
      }
      setCode('')
      onVerified()
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message.toLowerCase() : ''
      const errorCode = err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? '').toLowerCase() : ''
      const combined = errorCode + ' ' + rawMessage
      setError(
        /expired|otp_expired|already.?used|token.?not.?found/.test(combined)
          ? 'This code expired or was already used. Try Login first, or request a new code.'
          : /network|fetch|timeout|connection/.test(combined)
            ? 'Unable to connect. Check your internet connection and try again.'
            : /rate.?limit|429|too many/.test(combined)
              ? 'Too many attempts. Please try again later.'
              : 'This code was not accepted. Use the most recent email or request a new code.',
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
        placeholder="Enter your code"
        placeholderTextColor="#93AEA5"
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={8}
        editable={!verifying}
        accessibilityLabel="Email verification code"
      />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <Pressable
        style={[styles.button, verifying && styles.disabled]}
        disabled={verifying}
        onPress={() => void verify()}
        accessibilityRole="button"
        accessibilityLabel="Verify email"
      >
        {verifying
          ? <ActivityIndicator color="#08231C"/>
          : <Text style={styles.buttonText}>Verify Email</Text>}
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { paddingTop: 16, paddingBottom: 6 },
  label: { color: '#E8F3EF', fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: {
    color: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.07)',
    borderColor: 'rgba(255,255,255,0.18)', borderWidth: 1,
    borderRadius: 12, minHeight: 52, paddingHorizontal: 14, fontSize: 17,
    letterSpacing: 3,
  },
  error: { color: '#FDA29B', fontSize: 12, marginTop: 9, lineHeight: 18 },
  button: {
    marginTop: 15, backgroundColor: '#3BE8AB',
    borderRadius: 12, minHeight: 50, alignItems: 'center', justifyContent: 'center',
  },
  disabled: { opacity: 0.65 },
  buttonText: { color: '#08231C', fontWeight: '800', fontSize: 15 },
})
