import { AppIcon } from '@/components/AppIcon'
// ui-polish: type-scale
import { useCallback, useRef, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import { AdminShell, adminColors } from '@/components/admin/AdminShell'
import { supabase } from '@/services/supabase'
import { adminStatCards } from '@/utils/adminHelpers'
import { isSavingsExpenseCategory } from '@/utils/categoryHelpers'
import { adminStatsFromRpc } from '@/utils/adminDashboardCounts'

type Stats = {
  total_users: number
  active_users: number
  admins: number
  expenses_count: number
}

type Account = {
  id: string
  full_name: string | null
  email: string | null
  role: string
  status: string
  created_at: string
}

type Category = {
  id: number
  slug: string
  name: string
  icon: string
  color: string
}

export default function AdminOverviewScreen() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestId = useRef(0)

  const loadData = useCallback(async () => {
    const currentRequestId = ++requestId.current
    setLoading(true)
    setError('')

    try {
      const [statsResult, accountsResult, categoriesResult] = await Promise.all([
        supabase.rpc('admin_stats'),
        supabase
          .from('profiles')
          .select('id, full_name, email, role, status, created_at')
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('categories')
          .select('id, slug, name, icon, color, is_active')
          .is('user_id', null)
          .eq('is_active', true)
          .order('sort_order'),
      ])
      if (currentRequestId !== requestId.current) return

      if (statsResult.error) throw statsResult.error
      const validStats = adminStatsFromRpc(statsResult.data)
      if (!validStats) {
        setStats(null)
        throw new Error('Unable to load admin statistics. The server returned invalid metrics.')
      }
      if (accountsResult.error) throw accountsResult.error
      if (categoriesResult.error) throw categoriesResult.error

      setStats(validStats)
      setAccounts((accountsResult.data ?? []) as Account[])
      setCategories(((categoriesResult.data ?? []) as Category[])
        .filter((category) => !isSavingsExpenseCategory(category))
        .slice(0, 4))
    } catch (err) {
      if (currentRequestId === requestId.current) {
        setStats(null)
        setAccounts([])
        setCategories([])
        console.error('Admin overview error:', err)
        setError(err instanceof Error ? err.message : 'Unable to load admin overview.')
      }
    } finally {
      if (currentRequestId === requestId.current) setLoading(false)
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      void loadData()
    }, [loadData]),
  )

  const cards = adminStatCards(stats)

  return (
    <AdminShell title="Overview" subtitle="A summary of Track Mo, Pake Ko! system activity.">
      <View style={styles.toolbar}>
        <Text style={styles.toolbarHint}>Overview summary</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh overview"
          disabled={loading}
          onPress={() => void loadData()}
          style={({ pressed }) => [
            styles.refreshButton,
            (pressed || loading) && styles.refreshButtonPressed,
          ]}
        >
          {loading
            ? <ActivityIndicator size="small" color={adminColors.primary} />
            : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <AppIcon name="refresh" color={styles.refreshText.color} size={16} />
              <Text style={styles.refreshText}>Refresh</Text>
            </View>}
        </Pressable>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.grid}>
        {cards.map((card) => (
          <View key={card.label} style={styles.statCard}>
            <Text style={styles.statLabel}>{card.label}</Text>
            <Text style={styles.statValue}>
              {loading ? '—' : (card.value ?? '—').toLocaleString()}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Recent registered accounts</Text>
        <Text style={styles.sectionHint}>The five most recently registered accounts.</Text>
        {loading ? (
          <ActivityIndicator color={adminColors.primary} style={{ margin: 22 }} />
        ) : accounts.length === 0 ? (
          <Text style={styles.empty}>No registered accounts available.</Text>
        ) : accounts.map((account) => (
          <View key={account.id} style={styles.accountRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(account.full_name || account.email || '?').slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={styles.accountInfo}>
              <Text style={styles.accountName}>{account.full_name || 'No name provided'}</Text>
              <Text style={styles.accountEmail}>{account.email || 'No email'}</Text>
              <Text style={styles.accountMeta}>
                {account.role === 'admin' ? 'Administrator' : 'User'} · {account.status}
              </Text>
            </View>
            <Text style={styles.accountDate}>
              {new Date(account.created_at).toLocaleDateString('en-PH', {
                timeZone: 'Asia/Manila',
                month: 'short', day: 'numeric', year: 'numeric',
              })}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Default categories</Text>
        {categories.length === 0 && !loading ? (
          <Text style={styles.empty}>No active categories.</Text>
        ) : categories.map((category) => (
          <View key={category.id} style={styles.categoryRow}>
            <View style={[styles.categoryDot, { backgroundColor: category.color || adminColors.primary }]} />
            <Text style={styles.categoryName}>{category.name}</Text>
          </View>
        ))}
      </View>
    </AdminShell>
  )
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  toolbarHint: { color: adminColors.muted, fontSize: 12.5, fontWeight: '600' },
  refreshButton: { minHeight: 44, paddingHorizontal: 12, borderRadius: 9, borderWidth: 1, borderColor: adminColors.border, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  refreshButtonPressed: { opacity: 0.55 },
  refreshText: { color: adminColors.primary, fontSize: 12.5, fontWeight: '800' },
  error: { color: adminColors.danger, backgroundColor: '#FEECEC', padding: 12, borderRadius: 9, fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { flexGrow: 1, flexBasis: '45%', minWidth: 130, minHeight: 104, backgroundColor: '#FFFFFF', borderRadius: 13, borderWidth: 1, borderColor: adminColors.border, padding: 14 },
  statLabel: { color: adminColors.muted, fontSize: 12.5, fontWeight: '600' },
  statValue: { color: adminColors.text, fontSize: 27, fontWeight: '900', marginTop: 12 },
  section: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: adminColors.border, padding: 15 },
  sectionTitle: { color: adminColors.text, fontSize: 15, fontWeight: '900' },
  sectionHint: { color: adminColors.muted, fontSize: 12.5, marginTop: 4, marginBottom: 8 },
  empty: { color: adminColors.muted, fontSize: 13, paddingVertical: 18, textAlign: 'center' },
  accountRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: 1, borderTopColor: '#EAF1EE', gap: 9 },
  avatar: { width: 35, height: 35, borderRadius: 18, backgroundColor: '#DCEFEA', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: adminColors.primary, fontSize: 15, fontWeight: '900' },
  accountInfo: { flex: 1 },
  accountName: { color: adminColors.text, fontSize: 13, fontWeight: '800' },
  accountEmail: { color: adminColors.muted, fontSize: 12, marginTop: 2 },
  accountMeta: { color: adminColors.muted, fontSize: 12, marginTop: 3, textTransform: 'capitalize' },
  accountDate: { color: adminColors.muted, fontSize: 11 },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12 },
  categoryDot: { width: 11, height: 11, borderRadius: 6 },
  categoryName: { color: adminColors.text, fontSize: 13, fontWeight: '700' },
})
