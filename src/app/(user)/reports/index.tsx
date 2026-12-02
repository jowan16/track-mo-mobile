import { AppIcon } from '@/components/AppIcon'
// ui-polish: type-scale
import { useAppTheme } from '@/context/ThemeContext'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useFocusEffect } from 'expo-router'

import { UserPageHeader } from '@/components/user-navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/services/supabase'
import { listSavingsContributions } from '@/services/savings'
import { queryPages } from '@/services/queryPages'

type Mode = 'weekly' | 'monthly' | 'yearly'

type Category = {
  id: number
  name: string
  icon: string
  color: string
}

type Expense = {
  id: string
  category_id: number
  amount: number
  spent_on: string
  is_archived: boolean
}

type Budget = {
  category_id: number
  amount: number
}

const LIGHT_C = {
  canvas: '#f6f7f5',
  white: '#ffffff',
  ink: '#14201c',
  muted: '#68756f',
  line: '#e4e8e5',
  brand: '#0f766e',
  pale: '#e6f4f1',
  orange: '#c2410c',
  red: '#b42318',
}
function getC(dark: boolean) { return dark ? {
  canvas: '#101a18',
  white: '#1b2a26',
  ink: '#edf5f1',
  muted: '#a9b8b1',
  line: '#30413a',
  brand: '#55c6b0',
  pale: '#203d36',
  orange: '#ffad70',
  red: '#ff8178',
} : LIGHT_C }


const peso = (value: number) =>
  `₱ ${value.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function monthLabel(year: number, month: number) {
  return new Date(year, month - 1, 1).toLocaleDateString('en-PH', {
    month: 'short',
  })
}

export default function ReportsScreen() {
  const { resolvedTheme } = useAppTheme()
  const dark = resolvedTheme === 'dark'
  const C = getC(dark)
  const styles = makeStyles(dark, C)

  const { profile } = useAuth()
  const hasFocusedOnce = useRef(false)
  const today = new Date()

  const [mode, setMode] = useState<Mode>('weekly')
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth() + 1)
  const [weekStart, setWeekStart] = useState(() => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
    return date
  })
  const [categories, setCategories] = useState<Category[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [savings, setSavings] = useState<{ amount: number; saved_on: string }[]>([])
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const userId = profile?.id
  const loadReport = useCallback(async () => {
    if (!userId) return

    const weeklyEnd = new Date(weekStart)
    weeklyEnd.setDate(weeklyEnd.getDate() + 7)

    const previousWeekStart = new Date(weekStart)
    previousWeekStart.setDate(previousWeekStart.getDate() - 7)

    const from = mode === 'weekly'
      ? dateKey(previousWeekStart)
      : mode === 'monthly'
        ? dateKey(new Date(year, month - 2, 1))
        : `${year - 1}-01-01`

    const to = mode === 'weekly'
      ? dateKey(weeklyEnd)
      : mode === 'monthly'
        ? dateKey(new Date(year, month, 1))
        : `${year + 1}-01-01`

    try {
      const [categoryResult, trackedResult, expenseResult, budgetResult, savingsResult] =
        await Promise.all([
          supabase.from('categories').select('id,name,icon,color')
            .order('sort_order'),
          supabase.from('user_categories').select('category_id')
            .eq('user_id', userId),
          queryPages((start, end) => supabase.from('expenses').select('id,category_id,amount,spent_on,is_archived')
            .eq('user_id', userId).eq('is_archived', false)
            .gte('spent_on', from).lt('spent_on', to)
            .order('spent_on', { ascending: true })
            .order('id', { ascending: true })
            .range(start, end)),
          supabase.from('budgets').select('category_id,amount')
            .eq('user_id', userId).eq('is_archived', false)
            .eq('month', month).eq('year', year),

          listSavingsContributions(userId),
        ])

      if (categoryResult.error) throw categoryResult.error
      if (trackedResult.error) throw trackedResult.error
      if (expenseResult.error) throw expenseResult.error
      if (budgetResult.error) throw budgetResult.error
      setError('')
      setSavings(
        savingsResult
          .filter((item) => item.saved_on <= dateKey(new Date()))
          .map((item) => ({ amount: item.amount, saved_on: item.saved_on })),
      )

      const trackedIds = new Set(
        (trackedResult.data ?? []).map((item) => Number(item.category_id)),
      )

      const historicalExpenses = (
        (expenseResult.data ?? []) as Expense[]
      ).map((item) => ({ ...item, amount: Number(item.amount) }))
      const expenseCategoryIds = new Set(
        historicalExpenses.map((item) => item.category_id),
      )

      // Keep historical category totals visible after a category is removed
      // from the tracked selection. Budget calculations remain tracked-only.
      setCategories(
        ((categoryResult.data ?? []) as Category[])
          .filter(
            (item) =>
              trackedIds.has(item.id) || expenseCategoryIds.has(item.id),
          ),
      )

      setExpenses(historicalExpenses)

      setBudgets(
        ((budgetResult.data ?? []) as Budget[])
          .filter((item) => trackedIds.has(item.category_id))
          .map((item) => ({ ...item, amount: Number(item.amount) })),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load reports.')
    }
  }, [userId, mode, year, month, weekStart])

  useEffect(() => {
    let active = true

    // Use a unique topic for every effect instance. Screen remounts can happen
    // before Supabase finishes removing the previous subscribed channel.
    const channelTopic = `user-reports-categories:${profile?.id ?? 'guest'}:${Date.now()}:${Math.random().toString(36).slice(2)}`
    const channel = supabase
      .channel(channelTopic)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'categories' },
        () => {
          if (active) void loadReport()
        },
      )

    // Register callbacks before subscribing to the channel.
    channel.subscribe()

    const initialLoad = setTimeout(() => {
      loadReport().finally(() => {
        if (active) setLoading(false)
      })
    }, 0)

    return () => {
      active = false
      clearTimeout(initialLoad)
      void supabase.removeChannel(channel)
    }
  }, [loadReport, profile?.id])

  // Returning from the Savings page should refresh report figures.
  useFocusEffect(useCallback(() => {
    if (!hasFocusedOnce.current) {
      hasFocusedOnce.current = true
      return
    }
    void loadReport()
  }, [loadReport]))

  const refresh = async () => {
    setRefreshing(true)
    await loadReport()
    setRefreshing(false)
  }

  const currentExpenses = useMemo(
    () => expenses.filter((item) => {
      const d = new Date(`${item.spent_on}T00:00:00`)
      if (mode === 'weekly') {
        const end = new Date(weekStart)
        end.setDate(end.getDate() + 7)
        return d >= weekStart && d < end
      }
      return mode === 'monthly'
        ? d.getFullYear() === year && d.getMonth() + 1 === month
        : d.getFullYear() === year
    }),
    [expenses, mode, year, month, weekStart],
  )

  const previousExpenses = useMemo(
    () => expenses.filter((item) => {
      const d = new Date(`${item.spent_on}T00:00:00`)
      if (mode === 'weekly') {
        const previousStart = new Date(weekStart)
        previousStart.setDate(previousStart.getDate() - 7)
        return d >= previousStart && d < weekStart
      }
      return mode === 'monthly'
        ? new Date(year, month - 2, 1).getFullYear() === d.getFullYear()
          && new Date(year, month - 2, 1).getMonth() + 1 === d.getMonth() + 1
        : d.getFullYear() === year - 1
    }),
    [expenses, mode, year, month, weekStart],
  )

  const savingsStart = mode === 'weekly'
    ? dateKey(weekStart)
    : mode === 'monthly'
      ? dateKey(new Date(year, month - 1, 1))
      : year + '-01-01'
  const savingsEndExclusive = mode === 'weekly'
    ? (() => {
        const end = new Date(weekStart)
        end.setDate(end.getDate() + 7)
        return dateKey(end)
      })()
    : mode === 'monthly'
      ? dateKey(new Date(year, month, 1))
      : (year + 1) + '-01-01'

  const savingsAdded = savings
    .filter((item) => item.saved_on >= savingsStart && item.saved_on < savingsEndExclusive)
    .reduce((sum, item) => sum + item.amount, 0)
  const savingsBalanceAtPeriodEnd = savings
    .filter((item) => item.saved_on < savingsEndExclusive)
    .reduce((sum, item) => sum + item.amount, 0)

  const total = currentExpenses.reduce((sum, item) => sum + item.amount, 0)
  const previousTotal = previousExpenses.reduce((sum, item) => sum + item.amount, 0)
  const change = previousTotal > 0
    ? ((total - previousTotal) / previousTotal) * 100
    : null

  const categoryTotals = useMemo(() => {
    const totals = new Map<number, number>()
    currentExpenses.forEach((item) => {
      totals.set(item.category_id, (totals.get(item.category_id) ?? 0) + item.amount)
    })
    return categories
      .map((category) => ({
        ...category,
        total: totals.get(category.id) ?? 0,
      }))
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total)
  }, [currentExpenses, categories])

  const topCategory = categoryTotals[0]
  const maxCategory = Math.max(...categoryTotals.map((item) => item.total), 1)

  const chartData = useMemo(() => {
    if (mode === 'weekly') {
      return Array.from({ length: 7 }, (_, index) => {
        const date = new Date(weekStart)
        date.setDate(date.getDate() + index)
        const amount = currentExpenses
          .filter((item) => item.spent_on === dateKey(date))
          .reduce((sum, item) => sum + item.amount, 0)
        return {
          label: date.toLocaleDateString('en-PH', { weekday: 'short' }),
          amount,
        }
      })
    }

    if (mode === 'monthly') {
      const days = new Date(year, month, 0).getDate()
      return Array.from({ length: days }, (_, index) => {
        const day = index + 1
        const amount = currentExpenses
          .filter((item) => Number(item.spent_on.slice(8, 10)) === day)
          .reduce((sum, item) => sum + item.amount, 0)
        return { label: String(day), amount }
      })
    }

    return Array.from({ length: 12 }, (_, index) => {
      const amount = currentExpenses
        .filter((item) => Number(item.spent_on.slice(5, 7)) === index + 1)
        .reduce((sum, item) => sum + item.amount, 0)
      return { label: monthLabel(year, index + 1), amount }
    })
  }, [currentExpenses, mode, year, month, weekStart])

  const chartMax = Math.max(...chartData.map((item) => item.amount), 1)
  const periodName = mode === 'weekly'
    ? (() => {
        const end = new Date(weekStart)
        end.setDate(end.getDate() + 6)
        return `${weekStart.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}`
      })()
    : mode === 'monthly'
      ? new Date(year, month - 1, 1).toLocaleDateString('en-PH', {
          month: 'long', year: 'numeric',
        })
      : String(year)

  const insights = useMemo(() => {
    const result: string[] = []

    if (topCategory) {
      result.push(`${topCategory.name} is your highest spending category at ${peso(topCategory.total)}.`)
    }

    if (change !== null) {
      result.push(
        `Your spending ${change > 0 ? 'increased' : change < 0 ? 'decreased' : 'stayed the same'} by ${Math.abs(change).toFixed(1)}% compared with the previous ${mode === 'weekly' ? 'week' : mode === 'monthly' ? 'month' : 'year'}.`,
      )
    }

    budgets.forEach((budget) => {
      const spent = currentExpenses
        .filter((item) => item.category_id === budget.category_id)
        .reduce((sum, item) => sum + item.amount, 0)

      const category = categories.find((item) => item.id === budget.category_id)

      if (budget.amount > 0 && spent < budget.amount * 0.5) {
        result.push(`${category?.name ?? 'A category'} is still below 50% of its budget.`)
      }
    })

    if (result.length === 0) {
      result.push('Add expenses and budgets to see more spending insights.')
    }

    return result
  }, [topCategory, change, mode, budgets, currentExpenses, categories])

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <UserPageHeader title="Reports" subtitle="Understand where your money goes." />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        showsVerticalScrollIndicator={false}
      >
                <View style={styles.toggle}>
          {(['weekly', 'monthly', 'yearly'] as Mode[]).map((item) => (
            <Pressable accessibilityRole="button"
              key={item}
              onPress={() => {
                if (mode !== item) {
                  setLoading(true)
                  setMode(item)
                }
              }}
              style={[styles.toggleButton, mode === item && styles.toggleActive]}
            >
              <Text style={[styles.toggleText, mode === item && styles.toggleTextActive]}>
                {item === 'weekly' ? 'Weekly' : item === 'monthly' ? 'Monthly' : 'Yearly'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.periodRow}>
          <Pressable accessibilityRole="button"
            accessibilityLabel="Previous report period"
            style={styles.periodButton}
            onPress={() => {
              setLoading(true)
              if (mode === 'weekly') {
                setWeekStart((value) => {
                  const next = new Date(value)
                  next.setDate(next.getDate() - 7)
                  return next
                })
              } else if (mode === 'monthly') {
                if (month === 1) {
                  setMonth(12)
                  setYear((value) => value - 1)
                } else {
                  setMonth((value) => value - 1)
                }
              } else {
                setYear((value) => value - 1)
              }
            }}
          >
            <AppIcon name="back" color={styles.periodArrow.color} size={20} />
          </Pressable>
          <Text style={styles.periodText}>{periodName}</Text>
          <Pressable accessibilityRole="button"
            accessibilityLabel="Next report period"
            style={styles.periodButton}
            onPress={() => {
              setLoading(true)
              if (mode === 'weekly') {
                setWeekStart((value) => {
                  const next = new Date(value)
                  next.setDate(next.getDate() + 7)
                  return next
                })
              } else if (mode === 'monthly') {
                if (month === 12) {
                  setMonth(1)
                  setYear((value) => value + 1)
                } else {
                  setMonth((value) => value + 1)
                }
              } else {
                setYear((value) => value + 1)
              }
            }}
          >
            <AppIcon name="forward" color={styles.periodArrow.color} size={20} />
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={C.brand} style={styles.loader} />
        ) : error ? (
          <View style={styles.card}>
            <Text style={styles.error}>{error}</Text>
            <Pressable accessibilityRole="button" onPress={refresh}><Text style={styles.link}>Try again</Text></Pressable>
          </View>
        ) : (
          <>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>TOTAL SPENT</Text>
              <Text style={styles.summaryAmount}>{peso(total)}</Text>
              <Text style={styles.summaryPeriod}>{periodName}</Text>
            </View>

            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>SAVINGS ADDED IN THIS PERIOD</Text>
              <Text style={styles.summaryAmount}>{peso(savingsAdded)}</Text>
              <Text style={styles.summaryPeriod}>
                Savings balance as of period end: {peso(savingsBalanceAtPeriodEnd)}
              </Text>
              <Pressable
                onPress={() => router.push('/(user)/savings' as any)}
                accessibilityRole="button"
                style={{ paddingVertical: 10 }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <AppIcon name="forward" color={styles.link.color} size={16} />
                  <Text style={styles.link}>View savings history</Text>
                </View>
              </Pressable>
            </View>

            <View style={styles.statsRow}>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Vs. previous {mode === 'weekly' ? 'week' : mode === 'monthly' ? 'month' : 'year'}</Text>
                <Text style={[
                  styles.statValue,
                  change !== null && change > 0 ? styles.negative : styles.positive,
                ]}>
                  {change === null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(1)}%`}
                </Text>
                <Text style={styles.statHint}>
                  {previousTotal > 0 ? peso(previousTotal) : 'No previous data'}
                </Text>
              </View>

              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Top category</Text>
                <Text style={styles.statValue} numberOfLines={1}>
                  {topCategory?.name ?? '—'}
                </Text>
                <Text style={styles.statHint}>
                  {topCategory ? peso(topCategory.total) : 'No expenses yet'}
                </Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Spending over the {mode === 'weekly' ? 'week' : mode === 'monthly' ? 'month' : 'year'}</Text>
              <Text style={styles.muted}>{mode === 'yearly' ? 'Monthly spending totals' : 'Daily spending totals'}</Text>
              <View style={styles.chart}>
                {chartData.map((item, index) => (
                  <View key={`${item.label}-${index}`} style={styles.barColumn}>
                    <View style={styles.barTrack}>
                      <View style={[
                        styles.bar,
                        { height: `${Math.max((item.amount / chartMax) * 100, item.amount > 0 ? 4 : 0)}%` },
                      ]} />
                    </View>
                    {(mode !== 'monthly' || index % 5 === 0 || index === chartData.length - 1) && (
                      <Text style={styles.barLabel}>{item.label}</Text>
                    )}
                  </View>
                ))}
              </View>
              <Text style={styles.chartTotal}>{peso(total)} total</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Spending by category</Text>
              {categoryTotals.length === 0 ? (
                <Text style={styles.muted}>No spending recorded for this period.</Text>
              ) : categoryTotals.map((item) => (
                <View key={item.id} style={styles.categoryRow}>
                  <View style={styles.categoryInfo}>
                    <Text style={styles.categoryName}>{item.name}</Text>
                    <Text style={styles.categoryAmount}>{peso(item.total)}</Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View style={[
                      styles.progressFill,
                      { width: `${(item.total / maxCategory) * 100}%` },
                    ]} />
                  </View>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Insights</Text>
              {insights.map((item, index) => (
                <View key={index} style={styles.insightRow}>
                  <Text style={styles.insightBullet}>•</Text>
                  <Text style={styles.insightText}>{item}</Text>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Export your report</Text>
              <Text style={styles.muted}>Create a detailed report or a summary you can share.</Text>
              <View style={styles.exportRow}>
                <Pressable accessibilityRole="button"
                  style={styles.exportButton}
                  onPress={() => router.push({ pathname: '/(user)/reports/export' as any, params: { format: 'csv', mode, year: String(year), month: String(month), weekStart: dateKey(weekStart) } })}
                >
                  <Text style={styles.exportButtonText}>Export CSV</Text>
                </Pressable>
                <Pressable accessibilityRole="button"
                  style={styles.exportButton}
                  onPress={() => router.push({ pathname: '/(user)/reports/export' as any, params: { format: 'pdf', mode, year: String(year), month: String(month), weekStart: dateKey(weekStart) } })}
                >
                  <Text style={styles.exportButtonText}>Export PDF</Text>
                </Pressable>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

function makeStyles(dark: boolean, C: any) { return StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.canvas },
  header: {
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingVertical: 14,
      minHeight: 72,
      backgroundColor: dark ? '#1b2a26' : '#ffffff',
      borderBottomWidth: 1,
      borderBottomColor: dark ? '#30413a' : '#e4e8e5',
    },
  headerSpacer: { width: 44, height: 44 },
  headerText: { position: 'absolute', left: 72, right: 72, alignItems: 'center' },
  brand: { color: C.ink, fontSize: 24, fontWeight: '800', textAlign: 'center' },
  subtitle: { color: C.muted, fontSize: 13, marginTop: 3, textAlign: 'center' },
  content: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center', padding: 18, paddingBottom: 40, gap: 14 },
  headingRow: { marginBottom: 2 },
  title: { color: C.ink, fontSize: 25, fontWeight: '900' },
  muted: { color: C.muted, fontSize: 14, lineHeight: 19 },
  toggle: {
    flexDirection: 'row', backgroundColor: (dark ? '#2a3a34' : '#e9eeeb'),
    padding: 4, borderRadius: 12,
  },
  toggleButton: { flex: 1, minHeight: 44, paddingVertical: 10, borderRadius: 9, alignItems: 'center' },
  toggleActive: { backgroundColor: C.white },
  toggleText: { color: C.muted, fontSize: 14, fontWeight: '700' },
  toggleTextActive: { color: C.brand },
  periodRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  periodButton: {
    width: 44, height: 44, borderRadius: 11, backgroundColor: C.white,
    alignItems: 'center', justifyContent: 'center',
  },
  periodArrow: { color: C.brand, fontSize: 27, lineHeight: 38 },
  periodText: { color: C.ink, fontSize: 15, fontWeight: '800' },
  loader: { marginTop: 50 },
  card: {
    backgroundColor: C.white, borderRadius: 16, padding: 17,
    borderWidth: 1, borderColor: C.line, gap: 12,
  },
  summaryCard: {
    backgroundColor: C.brand, borderRadius: 17, padding: 20, gap: 7,
  },
  summaryLabel: { color: (dark ? '#1f403a' : '#c9e9e3'), fontSize: 12.5, fontWeight: '800', letterSpacing: 1 },
  summaryAmount: { color: C.white, fontSize: 29, fontWeight: '900' },
  summaryPeriod: { color: (dark ? '#1f403a' : '#d8efeb'), fontSize: 13 },
  statsRow: { flexDirection: 'row', gap: 10 },
  statCard: {
    flex: 1, minWidth: 0, backgroundColor: C.white,
    borderRadius: 15, padding: 14, borderWidth: 1, borderColor: C.line, gap: 7,
  },
  statLabel: { color: C.muted, fontSize: 12.5, fontWeight: '600' },
  statValue: { color: C.ink, fontSize: 17, fontWeight: '900' },
  statHint: { color: C.muted, fontSize: 12.5 },
  negative: { color: C.red },
  positive: { color: C.brand },
  cardTitle: { color: C.ink, fontSize: 16, fontWeight: '800' },
  chart: {
    height: 145, flexDirection: 'row', alignItems: 'flex-end',
    gap: 3, paddingTop: 10,
  },
  barColumn: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  barTrack: {
    width: '100%', height: 112, justifyContent: 'flex-end',
    backgroundColor: (dark ? '#2a3a34' : '#f0f4f1'), borderRadius: 4, overflow: 'hidden',
  },
  bar: { width: '100%', backgroundColor: C.brand, borderRadius: 4 },
  barLabel: { color: C.muted, fontSize: 8, marginTop: 5 },
  chartTotal: { color: C.muted, fontSize: 13, textAlign: 'right' },
  categoryRow: { gap: 7 },
  categoryInfo: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  categoryName: { color: C.ink, fontSize: 14, fontWeight: '700', flex: 1 },
  categoryAmount: { color: C.muted, fontSize: 13, fontWeight: '700' },
  progressTrack: { height: 8, backgroundColor: (dark ? '#2a3a34' : '#edf1ee'), borderRadius: 8, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: C.brand, borderRadius: 8 },
  insightRow: { flexDirection: 'row', gap: 9, alignItems: 'flex-start' },
  insightBullet: { color: C.brand, fontSize: 20, lineHeight: 28 },
  insightText: { color: C.muted, fontSize: 14, lineHeight: 19, flex: 1 },
  exportRow: { flexDirection: 'row', gap: 10 },
  exportButton: { flex: 1, backgroundColor: C.pale, padding: 13, borderRadius: 10, alignItems: 'center' },
  exportButtonText: { color: C.brand, fontSize: 14, fontWeight: '800' },
  error: { color: C.red, fontSize: 14 },
  link: { color: C.brand, fontWeight: '800' },
}) }
