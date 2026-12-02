import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { useState } from 'react'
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
import { SafeAreaView } from 'react-native-safe-area-context'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [sentEmail, setSentEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState('')

  const sendResetLink = async (address: string) => {
    setEmailError('')
    setFormError('')
    setLoading(true)

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(address, {
        redirectTo: 'trackmomobile://reset-password',
      })

      // Match the web app: do not reveal whether an email is registered.
      if (error) {
        // Keep provider details private and avoid exposing account state.
        setFormError(
          error.status === 429
            ? 'Too many password reset requests. Please wait before trying again.'
            : 'Unable to process your request right now. Please try again later.',
        )
        return
      }

      setSentEmail(address)
    } catch {
      setFormError('Unable to process your request right now. Please try again later.')
    } finally {
      setLoading(false)
    }
  }

  const handleReset = async () => {
    const normalizedEmail = email.trim()

    if (!normalizedEmail) {
      setEmailError('Enter your email address.')
      return
    }

    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setEmailError('Enter a valid email address.')
      return
    }

    await sendResetLink(normalizedEmail)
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
      >
        <View style={styles.brand}>
          <View style={styles.brandIcon}>
            <Image source={require('../../../assets/images/trackmo-mark.png')} style={styles.brandLogo} resizeMode="contain" accessibilityLabel="Track Mo logo" />
          </View>
          <Text style={styles.brandName}>Track Mo, Pake Ko!</Text>
          <Text style={styles.brandTagline}>Your money. Your control.</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>Forgot your password?</Text>
          <Text style={styles.description}>
            Enter your email and we will send you a link to choose a new one.
          </Text>

          {formError ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Text style={styles.errorBannerText}>{formError}</Text>
            </View>
          ) : null}

          {sentEmail ? (
            <View style={[styles.successBanner, { marginTop: 0, alignSelf: 'stretch' }]}>
              <Text style={styles.successTitle}>Check your email</Text>
              <Text style={styles.successText}>
                If this email is registered, a reset link is on its way. The link expires in 30 minutes.
              </Text>
              <Pressable
                style={styles.resendButton}
                onPress={() => void sendResetLink(sentEmail)}
                disabled={loading}
              >
                <Text style={styles.resendText}>
                  {loading ? 'Sending...' : 'Resend link'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={[styles.input, emailError ? styles.inputInvalid : null]}
            value={email}
            onChangeText={(value) => {
              setEmail(value)
              setEmailError('')
              setSentEmail('')
            }}
            placeholder="you@example.com"
            placeholderTextColor="#7F9A91"
            keyboardType="email-address"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!loading}
          />
          {emailError ? <Text style={styles.fieldError}>{emailError}</Text> : null}

          <Pressable
            style={[styles.button, loading && styles.disabledButton]}
            onPress={handleReset}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#E8F3EF" />
            ) : (
              <Text style={styles.buttonText}>Send reset link</Text>
            )}
          </Pressable>

          <Pressable
            style={styles.backButton}
            onPress={() => router.replace('/(auth)/login')}
            disabled={loading}
          >
            <Text style={styles.backText}>Back to log in</Text>
          </Pressable>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#04120F' },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 340, pointerEvents: 'none' },
  scrollContent: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  brand: { alignItems: 'center', marginBottom: 24 },
  brandIcon: { width: 68, height: 68, borderRadius: 19, backgroundColor: '#E6F4ED', alignItems: 'center', justifyContent: 'center', marginBottom: 12, shadowColor: '#3BE8AB', shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  brandLogo: { width: 60, height: 60 },
  brandTagline: { color: '#93AEA5', fontSize: 13, marginTop: 6, textAlign: 'center' },
  brandName: { color: '#E8F3EF', fontSize: 23, fontWeight: '800', textAlign: 'center' },
  card: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 22,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  title: { fontSize: 23, fontWeight: '800', color: '#E8F3EF' },
  description: { fontSize: 14, color: '#93AEA5', lineHeight: 21, marginTop: 8, marginBottom: 24 },
  label: { fontSize: 13, fontWeight: '700', color: '#E8F3EF', marginBottom: 7 },
  input: {
    height: 50, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', borderRadius: 11,
    paddingHorizontal: 13, fontSize: 14, color: '#E8F3EF', marginBottom: 18,
  },
  inputInvalid: { borderColor: '#FDA29B', marginBottom: 6 },
  fieldError: { color: '#FDA29B', fontSize: 12, marginBottom: 14 },
  errorBanner: {
    borderWidth: 1, borderColor: '#FDA29B', backgroundColor: 'rgba(253,162,155,0.10)',
    borderRadius: 12, padding: 14, marginBottom: 18,
  },
  errorBannerText: { color: '#FDA29B', fontSize: 13, lineHeight: 19 },
  button: {
    height: 50, borderRadius: 11, backgroundColor: '#3BE8AB',
    alignItems: 'center', justifyContent: 'center',
  },
  disabledButton: { opacity: 0.7 },
  buttonText: {
    color: '#04211A', fontSize: 14, fontWeight: '800' },
  backButton: { alignItems: 'center', marginTop: 20 },
  backText: { color: '#6FF0C2', fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
  successBanner: {
    width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: 16,
    borderWidth: 1, borderColor: '#86EFAC', backgroundColor: 'rgba(59,232,171,0.10)',
    borderRadius: 12, padding: 16,
  },
  successTitle: { color: '#6FF0C2', fontSize: 15, fontWeight: '800', marginBottom: 6 },
  successText: { color: '#6FF0C2', fontSize: 13, lineHeight: 19 },
  resendButton: { alignSelf: 'flex-start', marginTop: 12 },
  resendText: { color: '#6FF0C2', fontSize: 13, fontWeight: '800', textDecorationLine: 'underline' },
})
