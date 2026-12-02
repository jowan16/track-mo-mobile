import { Redirect } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/services/supabase'

type Destination =
  | '/(auth)/login'
  | '/(admin)'
  | '/(user)'
  | '/(user)/category-dashboard'

export default function IndexScreen() {
  const { session, profile, loading } = useAuth()
  if (loading) return <LoadingAccount />
  if (!session || !profile) return <Redirect href="/(auth)/login" />
  if (profile.role === 'admin') return <Redirect href="/(admin)" />
  return <CategoryDestination key={profile.id} userId={profile.id} />
}

function LoadingAccount() {
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ActivityIndicator size="large" color="#0F766E" />
    </SafeAreaView>
  )
}

function CategoryDestination({ userId }: { userId: string }) {
  const [destination, setDestination] = useState<Destination | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let mounted = true

    const checkSelectedCategories = async () => {
      try {
        const { data, error: queryError } = await supabase
          .from('user_categories')
          .select('category_id')
          .eq('user_id', userId)
          .limit(1)

        if (queryError) throw queryError
        if (mounted) setDestination(data?.length ? '/(user)' : '/(user)/category-dashboard')
      } catch (queryError) {
        console.error('Unable to check selected categories:', queryError)
        if (mounted) {
          setError(queryError instanceof Error ? queryError.message : 'Unable to check your selected categories.')
        }
      }
    }

    void checkSelectedCategories()
    return () => { mounted = false }
  }, [userId, retry])

  if (destination) {
    return <Redirect href={destination} />
  }

  if (error) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <Text style={styles.errorTitle}>Unable to load your account</Text>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryButton} onPress={() => { setError(''); setRetry((value) => value + 1) }}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </SafeAreaView>
    )
  }

  return <LoadingAccount />
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorTitle: { color: '#14201C', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  errorText: { color: '#64716B', fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 8 },
  retryButton: {
    marginTop: 18,
    backgroundColor: '#0F766E',
    borderRadius: 10,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  retryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
})
