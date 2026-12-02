import { useAppTheme } from '@/context/ThemeContext'

import { LinearGradient } from 'expo-linear-gradient'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  AppState,
  Modal,
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { useAuth } from '@/context/AuthContext'
import { CategoryIcon } from '@/components/CategoryIcon'
import { supabase, withValidSession } from '@/services/supabase'
import { listSavingsContributions } from '@/services/savings'
import { UserPageHeader } from '@/components/user-navigation'

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type Category = {
  id: number
  slug: string
  name: string
  icon: string
  color: string
  bg: string
  is_active: boolean
  sort_order: number
  show_in_picker: boolean
}

type Expense = {
  id: string
  user_id: string
  category_id: number
  amount: number
  spent_on: string
  payment_method: string
  note: string | null
  is_archived: boolean
  created_at: string
}

type Budget = {
  id: string
  user_id: string
  category_id: number
  month: number
  year: number
  amount: number
  is_archived: boolean
}

type DashboardData = {
  categories: Category[]
  expenses: Expense[]
  budgets: Budget[]
  savings: { amount: number; saved_on: string }[]
}

type SummaryCardProps = {
  title: string
  amount: string
  description: string
  symbol: string
  // Optional vector icon (CategoryIcon key) rendered instead of the text glyph.
  icon?: string
  color: string
  background: string
  styles: any
}

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const LIGHT_COLORS = {
  canvas: '#f6f7f5',
  ink: '#14201c',
  muted: '#4b5754',
  line: '#e4e8e5',
  brand: '#0f766e',
  danger: '#b42318',
}
function getCOLORS(dark: boolean) { return dark ? {
  canvas: '#101a18',
  ink: '#edf5f1',
  muted: '#a9b8b1',
  line: '#30413a',
  brand: '#55c6b0',
  danger: '#ff8178',
} : LIGHT_COLORS }


const CATEGORY_SYMBOLS: Record<string, string> = {
  bus: '↔',
  'plus-square': '+',
  utensils: '♨',
  zap: 'ϟ',
  play: '▶',
  'shopping-bag': '▣',
  home: '⌂',
  coins: '◉',
  'piggy-bank': '●',
}

function localDateString(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

// Current wall-clock time in Asia/Manila, the app's reference timezone for
// "current month" logic. The Manila values are projected onto a local Date so
// the existing localDateString()/getMonth() helpers keep working unchanged.
const manilaFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

function manilaNow(): Date {
  const parts = manilaFormatter.formatToParts(new Date())

  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value)

  return new Date(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour') % 24,
    value('minute'),
    value('second'),
  )
}

// "YYYY-MM" key for the current Manila month, used to detect a month rollover.
function manilaMonthKey() {
  return localDateString(manilaNow()).slice(0, 7)
}

function peso(value: number) {
  return `₱ ${value.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function shortDate(value: string) {
  const date = new Date(`${value}T00:00:00`)

  return date.toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
  })
}

function getGreeting() {
  const hour = new Date().getHours()

  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'

  return 'Good evening'
}

function getCurrentMonth() {
  return new Date().toLocaleDateString('en-PH', {
    month: 'long',
    year: 'numeric',
  })
}

function getCategorySymbol(icon: string) {
  return CATEGORY_SYMBOLS[icon] ?? '●'
}

function SummaryCard({
  title,
  amount,
  description,
  symbol,
  icon,
  color,
  background,
  styles,
}: SummaryCardProps) {
  // Keep large peso values inside the half-width card without truncating.
  const valueSize =
    amount.length > 16
      ? 16
      : amount.length > 13
        ? 18
        : amount.length > 10
          ? 21
          : 24

  return (
    <View style={styles.summaryCard}>
      <View style={[styles.summaryIcon, { backgroundColor: background }]}>
        {icon ? (
          <CategoryIcon icon={icon} color={color} size={42} />
        ) : (
          <Text style={[styles.summarySymbol, { color }]}>{symbol}</Text>
        )}
      </View>

      <Text
        style={styles.summaryTitle}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {title}
      </Text>
      <Text
        style={[styles.summaryAmount, { fontSize: valueSize }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
      >
        {amount}
      </Text>
      <Text style={styles.summaryDescription} numberOfLines={2}>
        {description}
      </Text>
    </View>
  )
}

function SectionHeader({
  title,
  subtitle,
  large,
  styles,
}: {
  title: string
  subtitle?: string
  large?: boolean
  styles: any
}) {
  return (
    <View style={[styles.sectionHeader, large && styles.sectionHeaderLarge]}>
      <Text
        style={[styles.sectionTitle, large && styles.sectionTitleLarge]}
        accessibilityRole="header"
      >
        {title}
      </Text>
      {subtitle ? (
        <Text style={[styles.sectionSubtitle, large && styles.sectionSubtitleLarge]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  )
}

// --------------------------------------------------
// DASHBOARD
// --------------------------------------------------

export default function UserDashboard() {
  const { resolvedTheme } = useAppTheme()
  const dark = resolvedTheme === 'dark'
  const COLORS = getCOLORS(dark)
  const styles = makeStyles(dark, COLORS)

  const { profile, signOut } = useAuth()
  const realtimeInstanceId = useId().replace(/:/g, '')
  const hasFocusedOnce = useRef(false)

  const [data, setData] = useState<DashboardData>({
    categories: [],
    expenses: [],
    budgets: [],
    savings: [],
  })

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [availableCategories, setAvailableCategories] = useState<Category[]>([])
  const [categoryModalVisible, setCategoryModalVisible] = useState(false)
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<Set<number>>(new Set())
  const [savingCategories, setSavingCategories] = useState(false)

  // ------------------------------------------------
  // FETCH DASHBOARD DATA
  // ------------------------------------------------

  const loadDashboard = useCallback(async () => {
    if (!profile?.id) return

    setErrorMessage('')

    const now = manilaNow()

    const firstDayOfSixMonthsAgo = new Date(
      now.getFullYear(),
      now.getMonth() - 5,
      1,
    )

    const firstDayOfNextMonth = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      1,
    )

    const from = localDateString(firstDayOfSixMonthsAgo)
    const toExclusive = localDateString(firstDayOfNextMonth)

    try {
      const { results, error: requestError } = await withValidSession(async () => {
        const results = await Promise.all([
          supabase
            .from('categories')
            .select('*')
            .eq('is_active', true)
            .order('sort_order'),

          supabase
            .from('user_categories')
            .select('category_id')
            .eq('user_id', profile.id),

          supabase
            .from('expenses')
            .select('*')
            .eq('user_id', profile.id)
            .eq('is_archived', false)
            .gte('spent_on', from)
            .lt('spent_on', toExclusive)
            .order('spent_on', { ascending: false })
            .order('created_at', { ascending: false }),

          supabase
            .from('budgets')
            .select('*')
            .eq('user_id', profile.id)
            .eq('is_archived', false)
            .eq('month', now.getMonth() + 1)
            .eq('year', now.getFullYear()),

        ])

        // Return a single error to the session helper so it can refresh an
        // expired JWT and retry the complete dashboard load exactly once.
        return {
          results,
          error: results.find((result) => result.error)?.error ?? null,
        }
      })

      const [
        categoriesResult,
        userCategoriesResult,
        expensesResult,
        budgetsResult,
      ] = results

      if (requestError) throw requestError

      const savingsContributions = await listSavingsContributions(profile.id)

      const selectedCategoryIds = new Set(
        (userCategoriesResult.data ?? []).map(
          (item) => Number(item.category_id),
        ),
      )

      const allActiveCategories = (categoriesResult.data ?? []) as Category[]
      setAvailableCategories(allActiveCategories)

      const trackedCategories = allActiveCategories.filter((category) =>
        selectedCategoryIds.has(category.id),
      )

      const trackedIds = new Set(
        trackedCategories.map((category) => category.id),
      )

      const trackedExpenses = (
        (expensesResult.data ?? []) as Expense[]
      )
        .filter((expense) => trackedIds.has(expense.category_id))
        .map((expense) => ({
          ...expense,
          amount: Number(expense.amount),
        }))

      const activeBudgets = ((budgetsResult.data ?? []) as Budget[])
        .filter((budget) => trackedIds.has(budget.category_id))
        .map((budget) => ({
          ...budget,
          amount: Number(budget.amount),
        }))

      setData({
        categories: trackedCategories,
        expenses: trackedExpenses,
        budgets: activeBudgets,
        savings: savingsContributions
          .filter((item) => item.saved_on <= localDateString(now))
          .map((item) => ({ amount: item.amount, saved_on: item.saved_on })),
      })
    } catch (error) {
      console.error('Dashboard loading error:', error)

      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to load your dashboard.',
      )
    }
  }, [profile?.id])

  useEffect(() => {
    let mounted = true

    // Give each mounted dashboard its own channel topic. This prevents a
    // previously subscribed channel (for example after a fast refresh or
    // screen remount) from being reused when registering postgres_changes.
    const channel = supabase.channel(
      `user-dashboard-categories:${profile?.id ?? 'guest'}:${realtimeInstanceId}`,
    )

    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'categories' },
      () => {
        if (mounted) void loadDashboard()
      },
    )

    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'expenses',
        filter: `user_id=eq.${profile?.id ?? ''}`,
      },
      () => {
        if (mounted) void loadDashboard()
      },
    )

    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'budgets',
        filter: `user_id=eq.${profile?.id ?? ''}`,
      },
      () => {
        if (mounted) void loadDashboard()
      },
    )

    // Register all event handlers before subscribing.
    channel.subscribe()

    const initialize = async () => {
      setLoading(true)
      await loadDashboard()
      if (mounted) setLoading(false)
    }

    void initialize()

    return () => {
      mounted = false
      void supabase.removeChannel(channel)
    }
  }, [loadDashboard, profile?.id, realtimeInstanceId])

  // Reload on return from Savings without duplicating the initial load.
  useFocusEffect(useCallback(() => {
    if (!hasFocusedOnce.current) {
      hasFocusedOnce.current = true
      return
    }
    void loadDashboard()
  }, [loadDashboard]))

  // Reload when the app returns to the foreground so a month boundary crossed
  // while backgrounded is reflected immediately.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void loadDashboard()
    })

    return () => subscription.remove()
  }, [loadDashboard])

  // Watch the Asia/Manila month so an app left open across midnight rolls
  // over to the new month without waiting for a focus or foreground event.
  const monthKeyRef = useRef(manilaMonthKey())

  useEffect(() => {
    const interval = setInterval(() => {
      const next = manilaMonthKey()

      if (next !== monthKeyRef.current) {
        monthKeyRef.current = next
        void loadDashboard()
      }
    }, 30_000)

    return () => clearInterval(interval)
  }, [loadDashboard])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await loadDashboard()
    setRefreshing(false)
  }, [loadDashboard])

  // ------------------------------------------------
  // CALCULATIONS
  // ------------------------------------------------

  const now = manilaNow()
  const currentMonth = now.getMonth()
  const currentYear = now.getFullYear()

  const currentMonthExpenses = useMemo(
    () =>
      data.expenses.filter((expense) => {
        const date = new Date(`${expense.spent_on}T00:00:00`)

        return (
          date.getMonth() === currentMonth &&
          date.getFullYear() === currentYear
        )
      }),
    [data.expenses, currentMonth, currentYear],
  )

  const totalExpense = currentMonthExpenses.reduce(
    (total, expense) => total + expense.amount,
    0,
  )

  // Savings contributions are stored independently of expenses.
  // The balance persists from one month to the next.
  const totalSavings = data.savings.reduce(
    (sum, item) => sum + item.amount,
    0,
  )
  const savingsThisMonth = data.savings
    .filter((item) => item.saved_on.slice(0, 7) === localDateString(now).slice(0, 7))
    .reduce((sum, item) => sum + item.amount, 0)

  const totalBudget = data.budgets.reduce(
    (total, budget) => total + budget.amount,
    0,
  )

  const budgetedCategoryIds = useMemo(
    () => new Set(data.budgets.map((budget) => budget.category_id)),
    [data.budgets],
  )

  // Budget Remaining only subtracts spending in categories that have an
  // active budget for the current month. Unbudgeted expenses still count
  // toward Total Expense, but must not reduce the budget balance.
  const expenseAgainstBudgets = currentMonthExpenses
    .filter((expense) => budgetedCategoryIds.has(expense.category_id))
    .reduce((total, expense) => total + expense.amount, 0)

  const budgetRemaining = totalBudget - expenseAgainstBudgets

  // Keep the overall budget health percentage consistent with Budget Remaining:
  // only expenses in categories with an active budget count against the budget.
  const budgetedExpensePercentage = totalBudget > 0
    ? (expenseAgainstBudgets / totalBudget) * 100
    : 0

  const categorySpending = useMemo(() => {
    return data.categories.map((category) => {
      const spent = currentMonthExpenses
        .filter((expense) => expense.category_id === category.id)
        .reduce((total, expense) => total + expense.amount, 0)

      const budget = data.budgets.find(
        (item) => item.category_id === category.id,
      )

      return {
        category,
        spent,
        budget: budget?.amount ?? 0,
        percentage: budget?.amount
          ? (spent / budget.amount) * 100
          : 0,
      }
    })
  }, [data.categories, data.budgets, currentMonthExpenses])

  const monthLabels = useMemo(() => {
    return Array.from({ length: 6 }, (_, index) => {
      const date = new Date(currentYear, currentMonth - 5 + index, 1)

      return {
        month: date.toLocaleDateString('en-PH', { month: 'short' }),
        year: date.getFullYear(),
        total: data.expenses
          .filter((expense) => {
            const expenseDate = new Date(`${expense.spent_on}T00:00:00`)

            return (
              expenseDate.getMonth() === date.getMonth() &&
              expenseDate.getFullYear() === date.getFullYear()
            )
          })
          .reduce((total, expense) => total + expense.amount, 0),
      }
    })
  }, [data.expenses, currentMonth, currentYear])

  const maximumMonthlyExpense = Math.max(
    ...monthLabels.map((item) => item.total),
    1,
  )

  const trackedCategoryCount = data.categories.length
  const expenseEntryCount = currentMonthExpenses.length

  // Recent Transactions: only the current calendar month (by spent_on, never
  // the record's created_at), most recent first, limited AFTER the filter so
  // older months can never push this month's entries out of the list.
  const recentExpenses = useMemo(
    () =>
      currentMonthExpenses
        .slice()
        .sort((a, b) =>
          a.spent_on === b.spent_on
            ? b.created_at.localeCompare(a.created_at)
            : b.spent_on.localeCompare(a.spent_on),
        )
        .slice(0, 5),
    [currentMonthExpenses],
  )

  // ------------------------------------------------
  // CATEGORY PICKER (MATCHES WEB CATEGORY PICKER LOGIC)
  // ------------------------------------------------

  const pickerOptions = availableCategories.filter(
    (category) => category.is_active && category.show_in_picker && category.slug !== 'savings',
  )

  const openCategoryPicker = () => {
    const pickerIds = new Set(pickerOptions.map((category) => category.id))
    setSelectedCategoryIds(
      new Set(data.categories.filter((category) => pickerIds.has(category.id)).map((category) => category.id)),
    )
    setCategoryModalVisible(true)
  }

  const handleToggleCategory = (categoryId: number) => {
    setSelectedCategoryIds((current) => {
      const next = new Set(current)
      if (next.has(categoryId)) next.delete(categoryId)
      else next.add(categoryId)
      return next
    })
  }

  const handleSaveCategories = async () => {
    if (!profile?.id || savingCategories) return
    const selectableIds = new Set(pickerOptions.map((category) => category.id))
    const selectedAvailableIds = [...selectedCategoryIds].filter((id) => selectableIds.has(id))
    if (selectedAvailableIds.length === 0) {
      Alert.alert('Select a category', 'Select at least one currently available category.')
      return
    }

    const currentlySelected = data.categories
      .filter((category) => selectableIds.has(category.id))
      .map((category) => category.id)
    const toAdd = selectedAvailableIds.filter((id) => !currentlySelected.includes(id))
    const toRemove = currentlySelected.filter((id) => !selectedCategoryIds.has(id))

    if (toAdd.length === 0 && toRemove.length === 0) {
      setCategoryModalVisible(false)
      return
    }

    const saveSelection = async () => {
      setSavingCategories(true)
      try {
        // The database function archives active budgets and changes category
        // selection in one transaction. It never touches expense records and
        // never restores archived budgets when a category is re-added.
        const { error } = await withValidSession(async () =>
          await supabase.rpc('set_user_category_selection', {
            p_add_category_ids: toAdd,
            p_remove_category_ids: toRemove,
          }),
        )
        if (error) throw error

        await loadDashboard()
        setCategoryModalVisible(false)
      } catch (error) {
        await loadDashboard()
        Alert.alert(
          'Unable to save categories',
          error instanceof Error ? error.message : 'Please try again.',
        )
      } finally {
        setSavingCategories(false)
      }
    }

    if (toRemove.length > 0) {
      Alert.alert(
        'Remove selected categories?',
        'Active budgets for these categories will be moved to Archive. Your expense history will be kept. If you add a category again, its old budgets will stay archived until you explicitly restore them.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Remove categories', style: 'destructive', onPress: () => { void saveSelection() } },
        ],
      )
      return
    }

    await saveSelection()
  }

  // ------------------------------------------------
  // SIGN OUT
  // ------------------------------------------------

  const handleSignOut = async () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut()
              router.replace('/(auth)/login')
            } catch (error) {
              Alert.alert(
                'Sign Out Failed',
                error instanceof Error
                  ? error.message
                  : 'Unable to sign out. Please try again.',
              )
            }
          },
        },
      ],
    )
  }

  // ------------------------------------------------
  // LOADING
  // ------------------------------------------------

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer} edges={['top', 'bottom']}>
        <ActivityIndicator size="large" color={COLORS.brand} />
        <Text style={styles.loadingText}>Preparing your dashboard...</Text>
      </SafeAreaView>
    )
  }

  // ------------------------------------------------
  // MAIN UI
  // ------------------------------------------------

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <UserPageHeader title="Track Mo, Pake Ko!" subtitle="Your personal finance overview" />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.brand}
          />
        }
      >
        {/* WELCOME PANEL */}

        <LinearGradient
          colors={['#0b3d36', '#0f766e', '#14a193']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.welcomeCard}
        >
          <Text style={styles.welcomeEyebrow}>YOUR FINANCIAL OVERVIEW</Text>

          <Text style={styles.welcomeTitle}>
            {getGreeting()},{'\n'}
            {profile?.full_name?.trim().split(' ')[0] || 'there'}!
          </Text>

          <Text style={styles.welcomeSubtitle}>
            Here's how your money is doing this month.
          </Text>

          <View style={styles.welcomeFooter}>
            <View>
              <Text style={styles.welcomeMonth}>{getCurrentMonth()}</Text>
              <Text style={styles.welcomeSmall}>Monthly overview</Text>
            </View>

            <View style={styles.welcomeBadge}>
              <Text style={styles.welcomeBadgeText}>● Active</Text>
            </View>
          </View>
        </LinearGradient>

        {/* ERROR */}

        {errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Unable to load some data</Text>
            <Text style={styles.errorMessage}>{errorMessage}</Text>
            <Pressable onPress={onRefresh} style={styles.retryButton} accessibilityRole="button">
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {/* SUMMARY CARDS */}

        <SectionHeader
          title="Your Overview"
          subtitle="A quick look at your finances"
          large
          styles={styles}
        />

        {/* SAVINGS: A SEPARATE BALANCE, NOT AN EXPENSE */}

        <Pressable
          onPress={() => router.push('/(user)/savings' as any)}
          accessibilityRole="button"
          accessibilityLabel="Open Savings"
          style={styles.savingsCard}
        >
          <View style={styles.savingsIcon}>
            <CategoryIcon icon="piggy-bank" color={dark ? '#6ee7a8' : '#16a34a'} size={34} />
          </View>

          <Text
            style={styles.summaryTitle}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            Total Accumulated Savings
          </Text>
          <Text style={styles.summaryAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {peso(totalSavings)}
          </Text>
          <Text style={styles.summaryDescription} numberOfLines={2}>
            {peso(savingsThisMonth)} saved this month · View savings ›
          </Text>
        </Pressable>

        <View style={styles.summaryGrid}>
          <SummaryCard
            title="Total Expense"
            amount={peso(totalExpense)}
            description="Spent this month"
            symbol="₱"
            color={dark ? '#ff8b84' : '#dc2626'}
            background={dark ? '#452321' : '#fee8ea'}
            styles={styles}
          />

          <SummaryCard
            title="Budget Remaining"
            amount={peso(budgetRemaining)}
            description={
              totalBudget > 0 ? 'From your monthly budgets' : 'No budget set'
            }
            symbol="◉"
            icon="target"
            color={dark ? '#55c6b0' : '#0f766e'}
            background={dark ? '#1e3a33' : '#e6f4f1'}
            styles={styles}
          />

          <SummaryCard
            title="Tracked Categories"
            amount={String(trackedCategoryCount)}
            description="Active categories"
            symbol="▦"
            color={dark ? '#a5b4fc' : '#4338ca'}
            background={dark ? '#272a4d' : '#eaedff'}
            styles={styles}
          />

          <SummaryCard
            title="Expense Entries"
            amount={String(expenseEntryCount)}
            description="Entries this month"
            symbol="↗"
            color={dark ? '#fdba74' : '#c2410c'}
            background={dark ? '#42291a' : '#fff1e0'}
            styles={styles}
          />
        </View>

        {/* QUICK ACTIONS */}

        <View style={{ marginBottom: 26 }}>
          <SectionHeader
            title="Quick Actions"
            subtitle="Manage your daily spending"
            styles={styles}
          />

          <Pressable
            onPress={() => router.push('/(user)/expenses' as any)}
            accessibilityRole="button"
            accessibilityLabel="Open expenses"
            style={{
              backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
              borderWidth: 1,
              borderColor: COLORS.line,
              borderRadius: 16,
              padding: 17,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 13,
                  backgroundColor: (dark ? '#203d36' : '#e6f4f1'),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: COLORS.brand, fontSize: 25, fontWeight: '800' }}>
                  +
                </Text>
              </View>

              <View style={{ flex: 1 }}>
                <Text style={{ color: COLORS.ink, fontSize: 15, fontWeight: '800' }}>
                  Add / View Expenses
                </Text>
                <Text style={{ color: COLORS.muted, fontSize: 13, marginTop: 4 }}>
                  Record and manage your transactions
                </Text>
              </View>
            </View>

            <Text style={{ color: COLORS.brand, fontSize: 24, fontWeight: '700' }}>
              ›
            </Text>
          </Pressable>

          {/* RECEIPT SCANNER SHORTCUT */}

          <Pressable
            onPress={() => router.push('/(user)/scan-receipt' as any)}
            accessibilityRole="button"
            accessibilityLabel="Scan your receipt"
            style={{
              marginTop: 11,
              backgroundColor: (dark ? '#203d36' : '#e6f4f1'),
              borderWidth: 1,
              borderColor: dark ? '#2e5a50' : '#c9e6df',
              borderRadius: 16,
              padding: 17,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  backgroundColor: (dark ? '#55c6b0' : '#0f766e'),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    color: (dark ? '#1b2a26' : '#ffffff'),
                    fontSize: 27,
                    fontWeight: '800',
                  }}
                >
                  ▧
                </Text>
              </View>

              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: dark ? '#e6f4f1' : '#0b3d36',
                    fontSize: 15,
                    fontWeight: '800',
                  }}
                >
                  Scan Your Receipt
                </Text>
                <Text
                  style={{
                    color: dark ? '#a9c9c1' : '#456b63',
                    fontSize: 13,
                    marginTop: 4,
                  }}
                >
                  Capture a receipt to add an expense
                </Text>
              </View>
            </View>

            <Text
              style={{
                color: (dark ? '#55c6b0' : '#0f766e'),
                fontSize: 24,
                fontWeight: '700',
              }}
            >
              ›
            </Text>
          </Pressable>
        </View>

        {/* QUICK CATEGORY PICKER - MATCHES THE WEB DASHBOARD */}

        <View style={{ marginBottom:  26 }}>
          <SectionHeader
            title="Your Categories"
            subtitle="Tap an icon to view expenses in that category"
            styles={styles}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 18, paddingVertical: 5, paddingRight: 8 }}
          >
            {categorySpending.map((item) => (
              <Pressable
                key={item.category.id}
                onPress={() => router.push({
                  pathname: '/(user)/expenses',
                  params: { category: String(item.category.id) },
                } as any)}
                accessibilityRole="button"
                accessibilityLabel={`${item.category.name}, ${peso(item.spent)} spent this month. Open category expenses.`}
                style={{ width: 76, alignItems: 'center' }}
              >
                <View
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 34,
                    backgroundColor: item.category.bg || '#e6f4f1',
                    borderWidth: 1,
                    borderColor: item.category.color || '#c9e6df',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CategoryIcon icon={item.category.icon} color={item.category.color || COLORS.brand} size={38} />
                </View>
                <Text
                  numberOfLines={1}
                  style={{ color: COLORS.ink, fontSize: 12.5, fontWeight: '700', marginTop: 8, width: '100%', textAlign: 'center' }}
                >
                  {item.category.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ color: COLORS.muted, fontSize: 11, marginTop: 3, width: '100%', textAlign: 'center' }}
                >
                  {peso(item.spent)}
                </Text>
              </Pressable>
            ))}

            <Pressable
              onPress={openCategoryPicker}
              accessibilityRole="button"
              accessibilityLabel="Add or edit categories"
              style={{ width: 76, alignItems: 'center' }}
            >
              <View
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: 34,
                  borderWidth: 1.5,
                  borderStyle: 'dashed',
                  borderColor: (dark ? '#55c6b0' : '#0f766e'),
                  backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: COLORS.brand, fontSize: 29, fontWeight: '500' }}>＋</Text>
              </View>
              <Text style={{ color: COLORS.brand, fontSize: 12.5, fontWeight: '700', marginTop: 8, textAlign: 'center' }}>
                Add category
              </Text>
              <Text style={{ color: COLORS.muted, fontSize: 11, marginTop: 3, textAlign: 'center' }}>
                Choose
              </Text>
            </Pressable>

          </ScrollView>
        </View>

        {/* BUDGET HEALTH */}

        <View style={styles.healthCard}>
          <View style={styles.healthTop}>
            <View>
              <Text style={styles.healthLabel}>MONTHLY BUDGET HEALTH</Text>
              <Text style={styles.healthAmount}>
                {peso(Math.max(budgetRemaining, 0))}
              </Text>
              <Text style={styles.healthDescription}>
                {budgetRemaining < 0
                  ? 'You have exceeded your total budget.'
                  : 'Remaining from your active budgets.'}
              </Text>
            </View>

            <View
              style={[
                styles.healthIcon,
                {
                  backgroundColor:
                    totalBudget > 0 && budgetedExpensePercentage >= 80
                      ? '#fff1e0'
                      : (dark ? '#203d36' : '#e6f4f1'),
                },
              ]}
            >
              <Text style={styles.healthIconText}>
                {totalBudget === 0
                  ? '—'
                  : budgetedExpensePercentage >= 100
                    ? '!'
                    : budgetedExpensePercentage >= 80
                      ? '!'
                      : '✓'}
              </Text>
            </View>
          </View>

          {totalBudget > 0 ? (
            <>
              <View style={styles.healthTrack} accessibilityRole="progressbar" accessibilityLabel="Budget used" accessibilityValue={{ min: 0, max: 100, now: Math.round(Math.min(budgetedExpensePercentage, 100)) }}>
                <View
                  style={[
                    styles.healthProgress,
                    {
                      width: `${Math.min(
                        budgetedExpensePercentage,
                        100,
                      )}%`,
                      backgroundColor:
                        budgetedExpensePercentage >= 100
                          ? '#dc2626'
                          : budgetedExpensePercentage >= 80
                            ? '#d97706'
                            : (dark ? '#55c6b0' : '#0f766e'),
                    },
                  ]}
                />
              </View>

              <View style={styles.healthFooter}>
                <Text style={styles.healthFooterText}>
                  {peso(expenseAgainstBudgets)} spent
                </Text>
                <Text style={styles.healthFooterText}>
                  {peso(totalBudget)} budget
                </Text>
              </View>
            </>
          ) : (
            <Text style={styles.emptyHint}>
              Create a budget to start tracking your spending.
            </Text>
          )}
        </View>

        {/* CATEGORY SPENDING */}

        <View style={styles.section}>
          <SectionHeader
            title="Spending by Category"
            subtitle="Your spending this month"
            styles={styles}
          />

          {categorySpending.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptySymbol}>▦</Text>
              <Text style={styles.emptyTitle}>No tracked categories yet</Text>
              <Text style={styles.emptyDescription}>
                Your selected categories will appear here.
              </Text>
            </View>
          ) : (
            <View style={styles.listCard}>
              {categorySpending.map((item) => {
                const progress = item.budget
                  ? Math.min(item.percentage, 100)
                  : 0

                return (
                  <View key={item.category.id} style={styles.categoryRow}>
                    <View
                      style={[
                        styles.categoryIcon,
                        { backgroundColor: item.category.bg || '#e6f4f1' },
                      ]}
                    >
                      <CategoryIcon icon={item.category.icon} color={item.category.color || COLORS.brand} size={28} />
                    </View>

                    <View style={styles.categoryContent}>
                      <View style={styles.categoryHeading}>
                        <Text style={styles.categoryName} numberOfLines={1}>
                          {item.category.name}
                        </Text>
                        <Text style={styles.categoryAmount}>
                          {peso(item.spent)}
                        </Text>
                      </View>

                      <View style={styles.categoryTrack}>
                        <View
                          style={[
                            styles.categoryProgress,
                            {
                              width: `${progress}%`,
                              backgroundColor:
                                item.percentage >= 100
                                  ? '#dc2626'
                                  : item.percentage >= 80
                                    ? '#d97706'
                                    : item.category.color || COLORS.brand,
                            },
                          ]}
                        />
                      </View>

                      <Text style={styles.categoryMeta}>
                        {item.budget > 0
                          ? `${peso(item.spent)} of ${peso(item.budget)}`
                          : 'No budget assigned'}
                      </Text>
                    </View>
                  </View>
                )
              })}
            </View>
          )}
        </View>

        {/* SIX-MONTH SPENDING TREND */}

        <View style={styles.section}>
          <SectionHeader
            title="Spending Trend"
            subtitle="Your expenses over the last six months"
            styles={styles}
          />

          <View style={styles.chartCard}>
            <View style={styles.chartTop}>
              <Text style={styles.chartTitle}>Monthly expenses</Text>
              <Text style={styles.chartUnit}>PHP (₱)</Text>
            </View>

            <View
              style={styles.barChart}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Spending over the last six months. ${monthLabels.map((item) => `${item.month}: ${peso(item.total)}`).join(', ')}`}
            >
              {monthLabels.map((item, index) => {
                const height = Math.max(
                  (item.total / maximumMonthlyExpense) * 130,
                  item.total > 0 ? 5 : 3,
                )

                const isCurrentMonth =
                  index === monthLabels.length - 1

                return (
                  <View key={`${item.year}-${item.month}`} style={styles.barColumn}>
                    <Text style={styles.barValue}>
                      {item.total > 0
                        ? item.total >= 1000
                          ? `${(item.total / 1000).toFixed(1)}k`
                          : Math.round(item.total).toString()
                        : '—'}
                    </Text>

                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.bar,
                          {
                            height,
                            backgroundColor: isCurrentMonth
                              ? COLORS.brand : (dark ? '#3a5a52' : '#a8d8d1'),
                          },
                        ]}
                      />
                    </View>

                    <Text
                      style={[
                        styles.barLabel,
                        isCurrentMonth && styles.currentBarLabel,
                      ]}
                    >
                      {item.month}
                    </Text>
                  </View>
                )
              })}
            </View>
          </View>
        </View>

        {/* RECENT TRANSACTIONS */}

        <View style={styles.section}>
          <SectionHeader
            title="Recent Transactions"
            subtitle="Your latest expense entries"
            styles={styles}
          />

          {recentExpenses.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptySymbol}>₱</Text>
              <Text style={styles.emptyTitle}>No transactions recorded this month.</Text>
              <Text style={styles.emptyDescription}>
                Your transactions will appear here when you start recording
                expenses.
              </Text>
              <Pressable
                onPress={() => router.push('/(user)/expenses' as any)}
                accessibilityRole="button"
                accessibilityLabel="Add your first expense"
                style={{ marginTop: 14, minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: COLORS.brand, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: dark ? '#1b2a26' : '#ffffff', fontSize: 15, fontWeight: '800' }}>Add an expense</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.listCard}>
              {recentExpenses.map((expense) => {
                const category = data.categories.find(
                  (item) => item.id === expense.category_id,
                )

                return (
                  <View key={expense.id} style={styles.transactionRow}>
                    <View
                      style={[
                        styles.categoryIcon,
                        {
                          backgroundColor: category?.bg || '#e6f4f1',
                        },
                      ]}
                    >
                      <CategoryIcon icon={category?.icon ?? 'coins'} color={category?.color || COLORS.brand} size={28} />
                    </View>

                    <View style={styles.transactionContent}>
                      <Text style={styles.transactionName} numberOfLines={1}>
                        {expense.note?.trim() ||
                          category?.name ||
                          'Expense'}
                      </Text>

                      <Text style={styles.transactionMeta}>
                        {category?.name ?? 'Uncategorized'} ·{' '}
                        {shortDate(expense.spent_on)}
                      </Text>
                    </View>

                    <Text style={styles.transactionAmount}>
                      -{peso(expense.amount)}
                    </Text>
                  </View>
                )
              })}
            </View>
          )}
        </View>

        {/* BUDGET PROGRESS */}

        <View style={styles.section}>
          <SectionHeader
            title="Budget Progress"
            subtitle="How each category is doing"
            styles={styles}
          />

          {categorySpending.filter((item) => item.budget > 0).length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptySymbol}>◉</Text>
              <Text style={styles.emptyTitle}>No active budgets</Text>
              <Text style={styles.emptyDescription}>
                Your active category budgets will appear here.
              </Text>
              <Pressable
                onPress={() => router.push('/(user)/budgets' as any)}
                accessibilityRole="button"
                accessibilityLabel="Set a budget"
                style={{ marginTop: 14, minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: COLORS.brand, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: dark ? '#1b2a26' : '#ffffff', fontSize: 15, fontWeight: '800' }}>Set a budget</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.listCard}>
              {categorySpending
                .filter((item) => item.budget > 0)
                .map((item) => (
                  <View key={item.category.id} style={styles.budgetRow}>
                    <View style={styles.budgetHeading}>
                      <Text style={styles.budgetName}>
                        {item.category.name}
                      </Text>

                      <Text style={styles.budgetPercentage}>
                        {Math.round(item.percentage)}%
                      </Text>
                    </View>

                    <View style={styles.categoryTrack}>
                      <View
                        style={[
                          styles.categoryProgress,
                          {
                            width: `${Math.min(item.percentage, 100)}%`,
                            backgroundColor:
                              item.percentage >= 100
                                ? '#dc2626'
                                : item.percentage >= 80
                                  ? '#d97706'
                                  : COLORS.brand,
                          },
                        ]}
                      />
                    </View>

                    <View style={styles.budgetFooter}>
                      <Text style={styles.budgetSpent}>
                        {peso(item.spent)} spent
                      </Text>

                      <Text style={styles.budgetLimit}>
                        {peso(item.budget)} limit
                      </Text>
                    </View>

                    {item.percentage >= 100 ? (
                      <Text style={styles.warningText}>
                        Over budget
                      </Text>
                    ) : item.percentage >= 80 ? (
                      <Text style={styles.warningText}>
                        Nearing budget limit
                      </Text>
                    ) : null}
                  </View>
                ))}
            </View>
          )}
        </View>

        {/* FOOTER */}

        <View style={styles.footer}>
          <Text style={styles.footerBrand}>Track Mo, Pake Ko!</Text>
          <Text style={styles.footerText}>Your money. Your control.</Text>
        </View>
      </ScrollView>

      <Modal
        visible={categoryModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCategoryModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(10, 25, 20, 0.48)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: (dark ? '#1b2a26' : '#ffffff'), borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, maxHeight: '88%' }}>
            <View style={{ alignSelf: 'center', width: 42, height: 5, borderRadius: 3, backgroundColor: dark ? '#3a4b44' : '#d8e0dc', marginBottom: 18 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ color: COLORS.ink, fontSize: 20, fontWeight: '800' }}>What do you want to track?</Text>
              <Pressable onPress={() => setCategoryModalVisible(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close category picker" disabled={savingCategories}>
                <Text style={{ color: COLORS.muted, fontSize: 26, lineHeight: 30 }}>×</Text>
              </Pressable>
            </View>
            <Text style={{ color: COLORS.muted, fontSize: 14, marginBottom: 14 }}>Choose the categories you spend on. You can change them anytime.</Text>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 8 }}>
              {pickerOptions.map((category) => {
                const isSelected = selectedCategoryIds.has(category.id)
                return (
                  <Pressable
                    key={category.id}
                    onPress={() => handleToggleCategory(category.id)}
                    disabled={savingCategories}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected, disabled: savingCategories }}
                    accessibilityLabel={category.name}
                    style={{ flexDirection: 'row', alignItems: 'center', padding: 13, borderRadius: 14, borderWidth: isSelected ? 2 : 1, borderColor: isSelected ? COLORS.brand : (dark ? '#3a4b44' : '#cbd3cf'), backgroundColor: isSelected ? (dark ? '#203d36' : '#e6f4f1') : (dark ? '#1b2a26' : '#ffffff'), opacity: savingCategories ? 0.65 : 1 }}
                  >
                    <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: category.bg || '#e6f4f1', alignItems: 'center', justifyContent: 'center', marginRight: 11 }}>
                      <CategoryIcon icon={category.icon} color={category.color || COLORS.brand} size={28} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: COLORS.ink, fontSize: 15, fontWeight: '800' }}>{category.name}</Text>
                      <Text style={{ color: COLORS.muted, fontSize: 12.5, marginTop: 3 }}>
                        {category.slug === 'transportation' ? 'Fare, fuel, commute' :
                          category.slug === 'medicine' ? 'Meds, checkups' :
                          category.slug === 'food-water' ? 'Meals, groceries, water' :
                          category.slug === 'bills-utilities' ? 'Electric, internet, water bill' :
                          category.slug === 'entertainment' ? 'Movies, games, outings' :
                          category.slug === 'shopping' ? 'Clothes, gadgets, other items' :
                          category.slug === 'rent' ? 'Housing and dorm' :
                          category.slug === 'others-savings' ? 'Other costs and savings' : ''}
                      </Text>
                      {isSelected ? <Text style={{ color: COLORS.brand, fontSize: 12.5, fontWeight: '800', marginTop: 3 }}>Selected</Text> : null}
                    </View>
                    <View style={{ width: 22, height: 22, borderRadius: 4, borderWidth: 1.5, borderColor: isSelected ? COLORS.brand : '#87938e', backgroundColor: isSelected ? COLORS.brand : (dark ? '#1b2a26' : '#ffffff'), alignItems: 'center', justifyContent: 'center' }}>
                      {isSelected ? <Text style={{ color: (dark ? '#1b2a26' : '#ffffff'), fontSize: 15, fontWeight: '800', lineHeight: 18 }}>✓</Text> : null}
                    </View>
                  </Pressable>
                )
              })}
              {pickerOptions.length === 0 ? <Text style={{ color: COLORS.muted, fontSize: 13, paddingVertical: 12 }}>No categories are currently available.</Text> : null}
            </ScrollView>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, marginBottom: 14 }}>
              <Text style={{ color: COLORS.muted, fontSize: 12 }}>{selectedCategoryIds.size} categories selected</Text>
              <Pressable onPress={() => setSelectedCategoryIds(new Set(pickerOptions.map((category) => category.id)))} disabled={savingCategories} hitSlop={14} accessibilityRole="button">
                <Text style={{ color: COLORS.brand, fontSize: 14, fontWeight: '800', textDecorationLine: 'underline' }}>Select all</Text>
              </Pressable>
            </View>
            <Pressable accessibilityRole="button" onPress={handleSaveCategories} disabled={savingCategories} style={{ backgroundColor: COLORS.brand, borderRadius: 13, paddingVertical: 14, alignItems: 'center', opacity: savingCategories ? 0.65 : 1 }}>
              {savingCategories ? <ActivityIndicator color="#ffffff" /> : <Text style={{ color: (dark ? '#1b2a26' : '#ffffff'), fontSize: 15, fontWeight: '800' }}>Save categories</Text>}
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

// --------------------------------------------------
// STYLES
// --------------------------------------------------

function makeStyles(dark: boolean, COLORS: any) { return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: COLORS.canvas,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: COLORS.muted,
    fontSize: 15,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 36,
  },
  header: {
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingVertical: 14,
      minHeight: 72,
      backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
      borderBottomWidth: 1,
      borderBottomColor: dark ? '#30413a' : '#e4e8e5',
    },
  brandMarkText: {
    color: (dark ? '#1b2a26' : '#ffffff'),
    fontSize: 25,
    fontWeight: '800',
  },
  brandName: { position: 'absolute', left: 72, right: 72, textAlign: 'center', fontSize: 24, fontWeight: '800', color: COLORS.ink },
  headerSpacer: { width: 44, height: 44 },
  signOutButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
    borderWidth: 1,
    borderColor: COLORS.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  signOutSymbol: {
    fontSize: 24,
    color: COLORS.danger,
  },
  welcomeCard: {
    borderRadius: 22,
    padding: 22,
    marginBottom: 28,
  },
  welcomeEyebrow: {
    color: '#b8e5dc',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  welcomeTitle: {
    color: '#ffffff',
    fontSize: 29,
    fontWeight: '800',
    lineHeight: 36,
    marginTop: 12,
  },
  welcomeSubtitle: {
    color: '#d4efea',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },
  welcomeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 23,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  welcomeMonth: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  welcomeSmall: {
    color: '#c5e6e0',
    fontSize: 12.5,
    marginTop: 3,
  },
  welcomeBadge: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  welcomeBadgeText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '700',
  },
  sectionHeader: {
    marginBottom: 13,
  },
  sectionHeaderLarge: {
    marginBottom: 18,
  },
  sectionTitle: {
    color: COLORS.ink,
    fontSize: 19,
    fontWeight: '800',
  },
  sectionTitleLarge: {
    fontSize: 24,
    letterSpacing: -0.4,
  },
  sectionSubtitle: {
    color: COLORS.muted,
    fontSize: 13,
    marginTop: 4,
  },
  sectionSubtitleLarge: {
    fontSize: 15,
    marginTop: 6,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 14,
    marginBottom: 26,
  },
  summaryCard: {
    width: '47.5%',
    minHeight: 200,
    backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
    borderRadius: 26,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 20,
  },
  savingsCard: {
    width: '100%',
    marginBottom: 14,
    backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
    borderRadius: 26,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 20,
  },
  savingsIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    backgroundColor: (dark ? '#1c3327' : '#e7f6ec'),
  },
  summaryIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  summarySymbol: {
    fontSize: 22,
    fontWeight: '800',
  },
  summaryTitle: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  summaryAmount: {
    color: COLORS.ink,
    fontSize: 24,
    fontWeight: '800',
    marginTop: 8,
    letterSpacing: -0.3,
  },
  summaryDescription: {
    color: (dark ? '#9aaba3' : '#84908b'),
    fontSize: 14,
    lineHeight: 19,
    marginTop: 8,
  },
  healthCard: {
    backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
    borderRadius: 19,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 17,
    marginBottom: 27,
  },
  healthTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  healthLabel: {
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  healthAmount: {
    fontSize: 25,
    fontWeight: '800',
    color: COLORS.ink,
    marginTop: 7,
  },
  healthDescription: {
    fontSize: 12.5,
    color: COLORS.muted,
    marginTop: 4,
  },
  healthIcon: {
    width: 43,
    height: 43,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  healthIconText: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.brand,
  },
  healthTrack: {
    height: 9,
    borderRadius: 10,
    backgroundColor: (dark ? '#2a3a34' : '#edf0ed'),
    overflow: 'hidden',
    marginTop: 19,
  },
  healthProgress: {
    height: '100%',
    borderRadius: 10,
  },
  healthFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 9,
  },
  healthFooterText: {
    color: COLORS.muted,
    fontSize: 12,
  },
  emptyHint: {
    color: COLORS.muted,
    fontSize: 13,
    marginTop: 15,
  },
  section: {
    marginBottom: 27,
  },
  listCard: {
    backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 18,
    paddingHorizontal: 14,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: dark ? '#26352f' : '#f0f2f0',
  },
  categoryIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categorySymbol: {
    fontSize: 21,
    fontWeight: '800',
  },
  categoryContent: {
    flex: 1,
  },
  categoryHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  categoryName: {
    flex: 1,
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  categoryAmount: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  categoryTrack: {
    height: 6,
    backgroundColor: (dark ? '#2a3a34' : '#edf0ed'),
    borderRadius: 10,
    overflow: 'hidden',
    marginTop: 9,
  },
  categoryProgress: {
    height: '100%',
    borderRadius: 10,
  },
  categoryMeta: {
    color: (dark ? '#9aaba3' : '#84908b'),
    fontSize: 12,
    marginTop: 5,
  },
  chartCard: {
    backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 18,
    padding: 16,
  },
  chartTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chartTitle: {
    fontSize: 14,
    color: COLORS.ink,
    fontWeight: '700',
  },
  chartUnit: {
    color: COLORS.muted,
    fontSize: 12,
  },
  barChart: {
    height: 190,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    marginTop: 15,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  barValue: {
    color: COLORS.muted,
    fontSize: 11,
    marginBottom: 7,
  },
  barTrack: {
    height: 135,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bar: {
    width: 19,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  barLabel: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 8,
  },
  currentBarLabel: {
    color: COLORS.brand,
    fontWeight: '800',
  },
  transactionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 11,
    borderBottomWidth: 1,
    borderBottomColor: dark ? '#26352f' : '#f0f2f0',
  },
  transactionContent: {
    flex: 1,
  },
  transactionName: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  transactionMeta: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 4,
  },
  transactionAmount: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  budgetRow: {
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: dark ? '#26352f' : '#f0f2f0',
  },
  budgetHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  budgetName: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  budgetPercentage: {
    color: COLORS.brand,
    fontSize: 13,
    fontWeight: '800',
  },
  budgetFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 7,
  },
  budgetSpent: {
    color: COLORS.muted,
    fontSize: 12,
  },
  budgetLimit: {
    color: COLORS.muted,
    fontSize: 12,
  },
  warningText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
  },
  emptyCard: {
    backgroundColor: (dark ? '#1b2a26' : '#ffffff'),
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 25,
    alignItems: 'center',
  },
  emptySymbol: {
    color: COLORS.brand,
    fontSize: 29,
    fontWeight: '800',
    marginBottom: 9,
  },
  emptyTitle: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  emptyDescription: {
    color: COLORS.muted,
    fontSize: 12.5,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 6,
  },
  errorCard: {
    backgroundColor: (dark ? '#402725' : '#fff1f0'),
    borderRadius: 15,
    padding: 15,
    marginBottom: 22,
  },
  errorTitle: {
    color: COLORS.danger,
    fontSize: 14,
    fontWeight: '800',
  },
  errorMessage: {
    color: (dark ? '#ffaaa3' : '#7f1d1d'),
    fontSize: 12.5,
    marginTop: 5,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 9,
    backgroundColor: (dark ? '#4a2828' : '#fee2e2'),
  },
  retryText: {
    color: COLORS.danger,
    fontSize: 12.5,
    fontWeight: '800',
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  footerBrand: {
    color: COLORS.brand,
    fontSize: 14,
    fontWeight: '800',
  },
  footerText: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 4,
  },
}) }
