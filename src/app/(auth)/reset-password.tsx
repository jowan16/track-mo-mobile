import { AppIcon } from '@/components/AppIcon'
import { LinearGradient } from 'expo-linear-gradient'
import { router, useLocalSearchParams } from 'expo-router'
import * as ExpoLinking from 'expo-linking'
import { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Alert,
  Keyboard,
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
import { getPasswordPolicyError, PASSWORD_POLICY_MESSAGE } from '@/utils/passwordPolicy'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAutoDismiss } from '@/hooks/useAutoDismiss'

export default function ResetPasswordScreen() {
  const { code, verified: verifiedParam } = useLocalSearchParams<{ code?: string; verified?: string }>()
  const hasExchangedCode = useRef(false)

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [verifying, setVerifying] = useState(true)
  const [verified, setVerified] = useState(false)
  const [saving, setSaving] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState('')

  const passwordsMatch = password.length > 0 && password === confirmPassword

  useAutoDismiss(passwordError, () => setPasswordError(''))
  useAutoDismiss(confirmError, () => setConfirmError(''))
  useAutoDismiss(formError, () => setFormError(''))

  useEffect(() => {
    let mounted = true

    const verifyResetLink = async (incomingCode?: string) => {
      if (hasExchangedCode.current || !incomingCode) return

      hasExchangedCode.current = true

      try {
        const { error } = await supabase.auth.exchangeCodeForSession(incomingCode)
        if (error) throw error
        if (mounted) setVerified(true)
      } catch (error) {
        console.warn('Password reset link verification failed:', error)
        if (mounted) setVerified(false)
      } finally {
        if (mounted) setVerifying(false)
      }
    }

    const readIncomingLink = async () => {
      const isAlreadyVerified = Array.isArray(verifiedParam)
        ? verifiedParam[0] === '1'
        : verifiedParam === '1'

      // The root deep-link handler already exchanged the recovery code and
      // intentionally kept the Supabase recovery session alive.
      if (isAlreadyVerified) {
        if (mounted) {
          setVerified(true)
          setVerifying(false)
        }
        return
      }

      const routeCode = Array.isArray(code) ? code[0] : code
      if (routeCode) {
        await verifyResetLink(routeCode)
        return
      }

      try {
        const initialUrl = await ExpoLinking.getInitialURL()
        const parsed = initialUrl ? ExpoLinking.parse(initialUrl) : null
        const queryCode = parsed?.queryParams?.code
        const incomingCode = Array.isArray(queryCode) ? queryCode[0] : queryCode
        if (typeof incomingCode === 'string' && incomingCode) {
          await verifyResetLink(incomingCode)
          return
        }
      } catch (error) {
        console.warn('Unable to read password reset link:', error)
      }

      if (mounted && !hasExchangedCode.current) {
        setVerified(false)
        setVerifying(false)
      }
    }

    void readIncomingLink()

    const subscription = ExpoLinking.addEventListener('url', ({ url }) => {
      const parsed = ExpoLinking.parse(url)
      const queryCode = parsed.queryParams?.code
      const incomingCode = Array.isArray(queryCode) ? queryCode[0] : queryCode
      if (typeof incomingCode === 'string' && incomingCode) {
        void verifyResetLink(incomingCode)
      }
    })

    return () => {
      mounted = false
      subscription.remove()
    }
  }, [code, verifiedParam])

  const passwordIssue = (value: string) => {
    if (!value) return 'Please enter a new password.'
    return getPasswordPolicyError(value) ?? ''
  }

  const confirmIssue = (value: string, confirmation: string) => {
    if (!confirmation) return 'Please confirm your new password.'
    if (value !== confirmation) return 'Passwords do not match.'
    return ''
  }

  // Both fields use the same rule: nothing shows until the first submit attempt,
  // then both validate live so neither field behaves differently from the other.
  const handlePasswordChange = (value: string) => {
    setPassword(value)
    setFormError('')
    setPasswordError(submitted ? passwordIssue(value) : '')
    setConfirmError(submitted ? confirmIssue(value, confirmPassword) : '')
  }

  const handleConfirmChange = (value: string) => {
    setConfirmPassword(value)
    setFormError('')
    setConfirmError(submitted ? confirmIssue(password, value) : '')
  }

  const handleUpdatePassword = async () => {
    Keyboard.dismiss()
    setSubmitted(true)
    setFormError('')

    const nextPasswordError = passwordIssue(password)
    const nextConfirmError = confirmIssue(password, confirmPassword)
    setPasswordError(nextPasswordError)
    setConfirmError(nextConfirmError)

    if (nextPasswordError || nextConfirmError || saving) return

    try {
      setSaving(true)

      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error

      // End the recovery session only after Supabase confirms the new password.
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
      if (signOutError) {
        console.warn('Password changed, but the recovery session could not be cleared:', signOutError)
      }

      Alert.alert(
        'Password updated',
        'Your password has been changed. Please sign in using your new password.',
        [
          {
            text: 'Continue',
            onPress: () => router.replace('/(auth)/login'),
          },
        ],
      )
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Unable to update your password. Please try again.',
      )
    } finally {
      setSaving(false)
    }
  }

  if (verifying) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <LinearGradient colors={['rgba(59,232,171,0.22)', 'rgba(59,232,171,0)']} style={styles.glow} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#5EEAD4" />
          <Text style={styles.loadingText}>Verifying reset link...</Text>
        </View>
      </SafeAreaView>
    )
  }

  if (!verified) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <LinearGradient colors={['rgba(59,232,171,0.22)', 'rgba(59,232,171,0)']} style={styles.glow} />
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
            <View style={styles.statusIcon}>
              <AppIcon name="error" color={styles.statusIconText.color} size={28} />
            </View>
            <Text style={styles.title}>Invalid or expired link</Text>
            <Text style={styles.description}>
              This password reset link is invalid or has expired. Request a
              new password reset email to continue.
            </Text>

            <Pressable
              style={styles.button}
              onPress={() => router.replace('/(auth)/forgot-password')}
            >
              <Text style={styles.buttonText}>Request a New Link</Text>
            </Pressable>

            <Pressable
              style={styles.secondaryButton}
              onPress={() => router.replace('/(auth)/login')}
            >
              <Text style={styles.secondaryButtonText}>Back to Log in</Text>
            </Pressable>
          </View>

          <Text style={styles.footer}>
            Track your expenses. Manage your budget. Stay in control.
          </Text>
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
          <Text style={styles.title}>Create a new password</Text>
          <Text style={styles.description}>
            {PASSWORD_POLICY_MESSAGE}
          </Text>

          {formError ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Text style={styles.errorBannerText}>{formError}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>New password</Text>
          <View style={[styles.passwordContainer, passwordError ? styles.inputInvalid : null]}>
            <TextInput
              style={styles.passwordInput}
              placeholder="Enter your new password"
              placeholderTextColor="#7F9A91"
              value={password}
              onChangeText={handlePasswordChange}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              returnKeyType="next"
            />
            <Pressable
              onPress={() => setShowPassword((previous) => !previous)}
              disabled={saving}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              <Text style={styles.showPassword}>{showPassword ? 'Hide' : 'Show'}</Text>
            </Pressable>
          </View>
          {passwordError ? <Text style={styles.fieldError}>{passwordError}</Text> : null}

          <Text style={styles.label}>Confirm new password</Text>
          <View style={[styles.passwordContainer, confirmError ? styles.inputInvalid : null]}>
            <TextInput
              style={styles.passwordInput}
              placeholder="Re-enter your new password"
              placeholderTextColor="#7F9A91"
              value={confirmPassword}
              onChangeText={handleConfirmChange}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              returnKeyType="done"
              onSubmitEditing={handleUpdatePassword}
            />
            <Pressable
              onPress={() => setShowPassword((previous) => !previous)}
              disabled={saving}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              <Text style={styles.showPassword}>{showPassword ? 'Hide' : 'Show'}</Text>
            </Pressable>
          </View>
          {confirmError ? <Text style={styles.fieldError}>{confirmError}</Text> : null}
          {confirmPassword && passwordsMatch ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <AppIcon name="check" color={styles.matchText.color} size={16} />
              <Text style={styles.matchText}>Passwords match</Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.button, saving && styles.disabledButton]}
            onPress={handleUpdatePassword}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#E8F3EF" />
            ) : (
              <Text style={styles.buttonText}>Update Password</Text>
            )}
          </Pressable>
        </View>

        <Text style={styles.footer}>Track your expenses. Manage your budget. Stay in control.</Text>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#04120F',
  },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 340, pointerEvents: 'none' },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 36,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#04120F',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#93AEA5',
    marginTop: 14,
  },
  brand: {
    alignItems: 'center',
    marginBottom: 26,
  },
  brandIcon: { width: 68, height: 68, borderRadius: 19, backgroundColor: '#E6F4ED', alignItems: 'center', justifyContent: 'center', marginBottom: 12, shadowColor: '#3BE8AB', shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  brandLogo: { width: 60, height: 60 },
  brandName: {
    color: '#E8F3EF',
    fontSize: 23,
    fontWeight: '800',
  },
  brandTagline: {
    color: '#93AEA5',
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  title: {
    color: '#E8F3EF',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  description: {
    color: '#93AEA5',
    fontSize: 13,
    marginTop: 7,
    marginBottom: 24,
    lineHeight: 19,
    textAlign: 'center',
  },
  label: {
    color: '#E8F3EF',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 7,
  },
  passwordContainer: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 11,
    paddingHorizontal: 12,
    marginBottom: 17,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  inputInvalid: {
    borderColor: '#FDA29B',
  },
  passwordInput: {
    flex: 1,
    height: '100%',
    color: '#E8F3EF',
    fontSize: 14,
  },
  showPassword: {
    color: '#6FF0C2',
    fontSize: 12,
    fontWeight: '700',
    paddingLeft: 8,
  },
  fieldError: {
    color: '#FDA29B',
    fontSize: 12,
    marginTop: -11,
    marginBottom: 13,
  },
  errorBanner: {
    borderWidth: 1,
    borderColor: '#FDA29B',
    backgroundColor: 'rgba(253,162,155,0.10)',
    borderRadius: 12,
    padding: 14,
    marginBottom: 18,
  },
  errorBannerText: { color: '#FDA29B', fontSize: 13, lineHeight: 19 },
  matchText: {
    color: '#6FF0C2',
    fontSize: 12,
    fontWeight: '700',
    marginTop: -10,
    marginBottom: 14,
  },
  statusIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(180,35,24,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(253,162,155,0.4)',
    marginBottom: 16,
  },
  statusIconText: {
    color: '#FDA29B',
    fontSize: 30,
    fontWeight: '800',
  },
  button: {
    height: 50,
    borderRadius: 11,
    backgroundColor: '#3BE8AB',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    shadowColor: '#064E3B',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  secondaryButton: {
    height: 46,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  secondaryButtonText: {
    color: '#6FF0C2',
    fontSize: 14,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.7,
  },
  buttonText: {
    color: '#04211A',
    fontSize: 15,
    fontWeight: '800',
  },
  footer: {
    color: '#A8BDB4',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 22,
    lineHeight: 17,
  },
})
