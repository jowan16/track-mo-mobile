import { Image } from 'expo-image'
import { Redirect, router } from 'expo-router'
import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/services/supabase'

type SetupMode = 'loading' | 'enroll' | 'verify' | 'error'

export default function AdminMfaScreen() {
  const { session, profile, loading: authLoading } = useAuth()
  const [mode, setMode] = useState<SetupMode>('loading')
  const [factorId, setFactorId] = useState('')
  const [challengeId, setChallengeId] = useState('')
  const [qrCode, setQrCode] = useState('')
  const [secret, setSecret] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let mounted = true

    const initialize = async () => {
      setMode('loading')
      setError('')

      try {
        const { data: assurance, error: assuranceError } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
        if (assuranceError) throw assuranceError

        if (assurance.currentLevel === 'aal2') {
          router.replace('/(admin)')
          return
        }

        const { data: factors, error: factorsError } =
          await supabase.auth.mfa.listFactors()
        if (factorsError) throw factorsError

        const verifiedFactor = factors.totp.find((factor) => factor.status === 'verified')

        if (verifiedFactor) {
          setFactorId(verifiedFactor.id)
          const { data: challenge, error: challengeError } =
            await supabase.auth.mfa.challenge({ factorId: verifiedFactor.id })
          if (challengeError) throw challengeError
          if (mounted) {
            setChallengeId(challenge.id)
            setMode('verify')
          }
          return
        }

        // An unverified factor has no retrievable QR secret. Remove only that
        // incomplete factor and create a fresh setup that the admin can finish.
        for (const pendingFactor of factors.totp) {
          if (pendingFactor.status !== 'verified') {
            const { error: unenrollError } = await supabase.auth.mfa.unenroll({
              factorId: pendingFactor.id,
            })
            if (unenrollError) throw unenrollError
          }
        }

        const { data: enrollment, error: enrollmentError } =
          await supabase.auth.mfa.enroll({
            factorType: 'totp',
            friendlyName: 'Track-Mo Administrator',
          })
        if (enrollmentError) throw enrollmentError

        const { data: challenge, error: challengeError } =
          await supabase.auth.mfa.challenge({ factorId: enrollment.id })
        if (challengeError) throw challengeError

        if (mounted) {
          setFactorId(enrollment.id)
          setChallengeId(challenge.id)
          setQrCode(enrollment.totp.qr_code)
          setSecret(enrollment.totp.secret)
          setMode('enroll')
        }
      } catch (caught) {
        console.error('Administrator MFA setup failed:', caught)
        if (mounted) {
          setError('Unable to initialize administrator MFA. Check your connection and try again.')
          setMode('error')
        }
      }
    }

    if (session && profile?.role === 'admin' && profile.status === 'active') {
      void initialize()
    }

    return () => {
      mounted = false
    }
  }, [session?.access_token, session?.user.id, profile?.role, profile?.status, attempt])

  const handleVerify = async () => {
    if (busy) return

    const normalizedCode = code.replace(/\s/g, '')
    if (!/^\d{6}$/.test(normalizedCode)) {
      setError('Enter the six-digit code from your authenticator app.')
      return
    }

    setBusy(true)
    setError('')

    try {
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId,
        code: normalizedCode,
      })
      if (verifyError) throw verifyError

      const { data: assurance, error: assuranceError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (assuranceError) throw assuranceError
      if (assurance.currentLevel !== 'aal2') {
        throw new Error('Administrator MFA verification did not reach the required assurance level.')
      }

      router.replace('/(admin)')
    } catch (caught) {
      setError(caught instanceof Error
        ? caught.message
        : 'The authenticator code could not be verified. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut({ scope: 'local' })
    router.replace('/(auth)/login')
  }

  if (authLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator color={MINT} size="large" />
      </SafeAreaView>
    )
  }

  if (!session || !profile || profile.role !== 'admin' || profile.status !== 'active') {
    return <Redirect href="/(auth)/login" />
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View pointerEvents="none" style={styles.glow} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brand}>
            <View style={styles.brandIcon}>
              <Text style={styles.brandMark}>TM</Text>
            </View>
            <Text style={styles.brandName}>Track Mo, Pake Ko!</Text>
            <Text style={styles.brandTagline}>Your money. Your control.</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.eyebrow}>ADMINISTRATOR SECURITY</Text>
            <Text style={styles.title}>Verify your identity</Text>
            <Text style={styles.description}>
              Administrator access requires a time-based code from an authenticator app.
            </Text>

            {mode === 'loading' ? (
              <View style={styles.loadingBlock}>
                <ActivityIndicator color={MINT} size="large" />
                <Text style={styles.muted}>Preparing your secure sign-in...</Text>
              </View>
            ) : null}

            {mode === 'enroll' ? (
              <View style={styles.setupBlock}>
                <Text style={styles.instruction}>
                  1. Open Google Authenticator, Microsoft Authenticator, or another TOTP app.
                </Text>
                {qrCode ? (
                  <View style={styles.qrFrame}>
                    <Image source={{ uri: qrCode }} style={styles.qrCode} contentFit="contain" />
                  </View>
                ) : null}
                <Text style={styles.instruction}>
                  2. Scan the QR code. If scanning is unavailable, enter this setup key manually:
                </Text>
                <Text selectable style={styles.secret}>{secret}</Text>
                <Text style={styles.instruction}>
                  3. Enter the six-digit code generated by your authenticator app to finish setup.
                </Text>
              </View>
            ) : null}

            {mode === 'verify' ? (
              <Text style={styles.instruction}>
                Enter the six-digit code from your registered authenticator app.
              </Text>
            ) : null}

            {mode === 'enroll' || mode === 'verify' ? (
              <>
                <Text style={styles.label}>AUTHENTICATOR CODE</Text>
                <TextInput
                  value={code}
                  onChangeText={(value) => {
                    setCode(value.replace(/\D/g, '').slice(0, 6))
                    setError('')
                  }}
                  style={styles.input}
                  placeholder="000000"
                  placeholderTextColor={MUTED}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  maxLength={6}
                  autoComplete="one-time-code"
                  editable={!busy}
                />
                <Pressable
                  style={[styles.primaryButton, busy && styles.disabledButton]}
                  onPress={handleVerify}
                  disabled={busy}
                >
                  {busy ? <ActivityIndicator color="#04211A" /> : null}
                  <Text style={styles.primaryButtonText}>
                    {busy ? 'Verifying...' : mode === 'enroll' ? 'Enable MFA and continue' : 'Verify and continue'}
                  </Text>
                </Pressable>
              </>
            ) : null}

            {mode === 'error' ? (
              <Pressable style={styles.primaryButton} onPress={() => setAttempt((value) => value + 1)}>
                <Text style={styles.primaryButtonText}>Try again</Text>
              </Pressable>
            ) : null}

            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

            <Pressable style={styles.signOutButton} onPress={handleSignOut}>
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const MINT = '#3BE8AB'
const INK = '#E8F3EF'
const MUTED = '#93AEA5'

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: '#04120F' },
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 320,
    backgroundColor: 'rgba(59,232,171,0.06)',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  brand: { alignItems: 'center', marginBottom: 24 },
  brandIcon: {
    width: 64,
    height: 64,
    borderRadius: 19,
    backgroundColor: '#E6F4ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  brandMark: { color: '#04211A', fontSize: 21, fontWeight: '900' },
  brandName: { color: INK, fontSize: 22, fontWeight: '800' },
  brandTagline: { color: MUTED, fontSize: 13, marginTop: 6 },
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
  eyebrow: { color: MINT, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, textAlign: 'center' },
  title: { color: INK, fontSize: 23, fontWeight: '800', textAlign: 'center', marginTop: 10 },
  description: { color: MUTED, fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 8, marginBottom: 22 },
  loadingBlock: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  muted: { color: MUTED, fontSize: 13 },
  setupBlock: { gap: 14, marginBottom: 20 },
  instruction: { color: INK, fontSize: 13, lineHeight: 20 },
  qrFrame: { alignSelf: 'center', padding: 12, borderRadius: 14, backgroundColor: '#FFFFFF' },
  qrCode: { width: 210, height: 210 },
  secret: {
    color: MINT,
    backgroundColor: 'rgba(59,232,171,0.08)',
    borderRadius: 10,
    padding: 12,
    textAlign: 'center',
    fontSize: 13,
    letterSpacing: 1.1,
    overflow: 'hidden',
  },
  label: { color: INK, fontSize: 12, fontWeight: '800', marginBottom: 8 },
  input: {
    height: 54,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.18)',
    borderRadius: 14,
    paddingHorizontal: 16,
    color: INK,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 8,
    textAlign: 'center',
    marginBottom: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  primaryButton: {
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: MINT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  disabledButton: { opacity: 0.75 },
  primaryButtonText: { color: '#04211A', fontSize: 14, fontWeight: '800' },
  error: {
    color: '#FDA29B',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 14,
    textAlign: 'center',
  },
  signOutButton: { alignItems: 'center', paddingVertical: 14, marginTop: 8 },
  signOutText: { color: MUTED, fontSize: 13, fontWeight: '700' },
})
