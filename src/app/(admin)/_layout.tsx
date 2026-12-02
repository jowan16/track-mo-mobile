import { Redirect, Stack } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/services/supabase'

type MfaStatus = 'checking' | 'required' | 'verified' | 'error'

export default function AdminLayout() {
  const { session, profile, loading } = useAuth()
  const [mfaStatus, setMfaStatus] = useState<MfaStatus>('checking')

  useEffect(() => {
    let mounted = true

    const checkAdminMfa = async () => {
      if (!session || profile?.role !== 'admin' || profile.status !== 'active') {
        setMfaStatus('checking')
        return
      }

      setMfaStatus('checking')
      try {
        const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
        if (error) throw error
        if (mounted) {
          setMfaStatus(data.currentLevel === 'aal2' ? 'verified' : 'required')
        }
      } catch (error) {
        console.error('Unable to verify administrator MFA status:', error)
        if (mounted) setMfaStatus('error')
      }
    }

    void checkAdminMfa()
    return () => {
      mounted = false
    }
  }, [session?.access_token, session?.user.id, profile?.role, profile?.status])

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <ActivityIndicator size="large" color="#3BE8AB" />
      </SafeAreaView>
    )
  }

  if (!session || !profile) {
    return <Redirect href="/(auth)/login" />
  }

  if (profile.role !== 'admin') {
    return <Redirect href="/" />
  }

  if (profile.status !== 'active') {
    return <Redirect href="/(auth)/login" />
  }

  if (mfaStatus === 'checking') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <ActivityIndicator size="large" color="#3BE8AB" />
      </SafeAreaView>
    )
  }

  if (mfaStatus === 'required') {
    return <Redirect href="/(auth)/admin-mfa" />
  }

  if (mfaStatus === 'error') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <ActivityIndicator size="large" color="#3BE8AB" />
      </SafeAreaView>
    )
  }

  return (
    <Stack screenOptions={{ headerShown: false, animation: "none" }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="users" />
      <Stack.Screen name="categories" />
      <Stack.Screen name="reports" />
      <Stack.Screen name="audit" />
    </Stack>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#04120F',
  },
})
