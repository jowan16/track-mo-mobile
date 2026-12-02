// ui-polish: type-scale

import { Redirect, Stack } from 'expo-router'
import { ActivityIndicator, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { UserDrawerProvider } from '@/components/user-navigation'
import { useAuth } from '@/context/AuthContext'

export default function UserLayout() {
  const { session, profile, loading } = useAuth()

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <ActivityIndicator size="large" color="#0f766e" />
      </SafeAreaView>
    )
  }

  if (!session || !profile) {
    return <Redirect href="/(auth)/login" />
  }

  if (profile.role === 'admin') {
    return <Redirect href="/(admin)" />
  }

  return (
    <UserDrawerProvider>
      <Stack screenOptions={{ headerShown: false, animation: "none" }} />
    </UserDrawerProvider>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
})
