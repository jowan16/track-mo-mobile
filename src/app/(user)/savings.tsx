import { useAppTheme } from '@/context/ThemeContext'
import { useAuth } from '@/context/AuthContext'
import { UserPageHeader } from '@/components/user-navigation'
import { AppIcon } from '@/components/AppIcon'
import { LinearGradient } from 'expo-linear-gradient'
import { useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import {
  addSavingsContribution,
  deleteSavingsContribution,
  listSavingsContributions,
  localSavingsDate,
  summarizeSavingsContributions,
  validateSavingsDate,
  type SavingsContribution,
} from '@/services/savings'

const peso = (value: number) =>
  '₱ ' + value.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

export default function SavingsScreen() {
  const { profile } = useAuth()
  const userId = profile?.id
  const { resolvedTheme } = useAppTheme()
  const dark = resolvedTheme === 'dark'
  const colors = {
    canvas: dark ? '#101a18' : '#f6f7f5',
    surface: dark ? '#1b2a26' : '#ffffff',
    ink: dark ? '#edf5f1' : '#14201c',
    muted: dark ? '#a9b8b1' : '#68756f',
    line: dark ? '#30413a' : '#e4e8e5',
    brand: dark ? '#55c6b0' : '#0f766e',
    danger: dark ? '#ff8178' : '#b42318',
    softGreen: dark ? '#22483c' : '#e9f6ef',
    softGreenText: dark ? '#96eac8' : '#0d7755',
    softDanger: dark ? '#452b2c' : '#fff0ef',
    pale: dark ? '#203630' : '#f0f5f1',
  }

  const [items, setItems] = useState<SavingsContribution[]>([])
  const [amount, setAmount] = useState('')
  const [savedOn, setSavedOn] = useState(localSavingsDate(new Date()))
  const [note, setNote] = useState('')
  const [historyFilter, setHistoryFilter] = useState<'all' | 'month'>('all')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // Form-level (save/server) errors live in the Add savings card, above the
  // button. Field errors render directly under their own input.
  const [formError, setFormError] = useState('')
  const [amountError, setAmountError] = useState('')
  const [dateError, setDateError] = useState('')
  const [noteError, setNoteError] = useState('')

  const load = useCallback(async () => {
    if (!userId) {
      setItems([])
      setLoading(false)
      return
    }
    try {
      setError('')
      const contributions = await listSavingsContributions(userId)
      setItems(contributions)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load savings.')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useFocusEffect(useCallback(() => {
    setLoading(true)
    void load()
  }, [load]))

  const refresh = useCallback(async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }, [load])

  const currentMonth = localSavingsDate(new Date()).slice(0, 7)
  const { totalSaved, savedThisMonth } = useMemo(
    () => summarizeSavingsContributions(items, currentMonth),
    [items, currentMonth],
  )
  const visibleHistory = useMemo(() =>
    historyFilter === 'month'
      ? items.filter((item) => item.saved_on.startsWith(currentMonth))
      : items,
    [items, currentMonth, historyFilter],
  )
  const monthName = new Date(Number(currentMonth.slice(0, 4)), Number(currentMonth.slice(5, 7)) - 1, 1)
    .toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
  const heroGradient: [string, string, string] = dark
    ? ['#173b35', '#11574d', '#0a6255']
    : ['#105e55', '#0c8172', '#17a28b']

  const submit = async () => {
    if (!profile?.id || saving) return

    // Validate here so each message can be shown under the field that
    // caused it instead of in a generic dialog.
    const cleaned = amount.trim()
    const nextAmountError = !/^\d{1,7}(?:\.\d{1,2})?$/.test(cleaned)
      ? 'Enter a valid amount with up to 2 decimal places.'
      : !(Number(cleaned) > 0 && Number(cleaned) <= 9999999.99)
        ? 'Savings amount must be greater than zero.'
        : ''
    const nextDateError = validateSavingsDate(savedOn)
      ? ''
      : 'Enter a valid date (YYYY-MM-DD) that is not in the future.'
    const nextNoteError = note.length > 500
      ? 'Your note must be 500 characters or fewer.'
      : ''

    setAmountError(nextAmountError)
    setDateError(nextDateError)
    setNoteError(nextNoteError)
    setFormError('')

    if (nextAmountError || nextDateError || nextNoteError) return

    setSaving(true)
    try {
      await addSavingsContribution(profile.id, amount, savedOn, note)
      setAmount('')
      setNote('')
      setSavedOn(localSavingsDate(new Date()))
      setAmountError('')
      setDateError('')
      setNoteError('')
      await load()
      Alert.alert('Saved', 'Your contribution has been added to your savings history.')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save contribution.')
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = (item: SavingsContribution) => {
    if (!profile?.id) return
    Alert.alert(
      'Delete savings contribution?',
      'This will permanently remove ' + peso(item.amount) +
        ' from your recorded savings. It will not affect any expense records.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteSavingsContribution(profile.id, item.id)
              await load()
            } catch (err) {
              Alert.alert('Delete failed', err instanceof Error ? err.message : 'Please try again.')
            }
          },
        },
      ],
    )
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={['top', 'bottom']}>
      <UserPageHeader title="Savings" subtitle="Your money, set aside for later" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />
          }
          contentContainerStyle={styles.content}
        >
          {/* Accumulated contributions carry over; this is not a goal bar. */}
          <LinearGradient colors={heroGradient} style={styles.heroCard}>
            <View style={styles.heroCircleLarge} />
            <View style={styles.heroCircleSmall} />
            <View style={styles.heroTop}>
              <View style={styles.heroBadge}>
                <AppIcon name="piggy-bank" size={21} color="#ffffff" />
              </View>
              <View style={styles.heroTag}>
                <AppIcon name="check" size={12} color="#d1fae5" />
                <Text style={styles.heroTagText}>Carries over monthly</Text>
              </View>
            </View>

            <Text style={styles.heroEyebrow}>TOTAL ACCUMULATED SAVINGS</Text>
            <Text
              style={styles.heroAmount}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.62}
            >
              {peso(totalSaved)}
            </Text>
            <Text style={styles.heroSubtext}>Your balance from all recorded deposits</Text>

            <View style={styles.heroDivider} />
            <View style={styles.heroStats}>
              <View style={styles.heroStat}>
                <Text style={styles.heroStatLabel}>Saved this month</Text>
                <Text style={styles.heroStatValue} numberOfLines={1} adjustsFontSizeToFit>
                  {peso(savedThisMonth)}
                </Text>
              </View>
              <View style={styles.heroStatDivider} />
              <View style={[styles.heroStat, { alignItems: 'flex-end' }]}>
                <Text style={styles.heroStatLabel}>Contributions</Text>
                <Text style={styles.heroStatValue}>{items.length}</Text>
              </View>
            </View>
          </LinearGradient>

          {/* Add savings remains the same database operation. */}
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <View style={styles.sectionHead}>
              <View style={[styles.sectionIcon, { backgroundColor: colors.softGreen }]}>
                <AppIcon name="add" color={colors.softGreenText} size={20} />
              </View>
              <View style={styles.sectionText}>
                <Text style={[styles.heading, { color: colors.ink }]}>Add to savings</Text>
                <Text style={[styles.sectionSubtitle, { color: colors.muted }]}>
                  A little today adds up over time
                </Text>
              </View>
            </View>

            <Text style={[styles.label, { color: colors.ink }]}>Amount</Text>
            <View style={[
              styles.amountField,
              { backgroundColor: colors.canvas, borderColor: amountError ? colors.danger : colors.line },
            ]}>
              <Text style={[styles.amountPrefix, { color: colors.brand }]}>₱</Text>
              <TextInput
                style={[styles.amountInput, { color: colors.ink }]}
                value={amount}
                onChangeText={(value) => {
                  setAmount(value)
                  setAmountError('')
                }}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={colors.muted}
                maxLength={10}
                accessibilityLabel="Savings amount"
              />
            </View>
            {amountError ? <Text style={[styles.fieldError, { color: colors.danger }]}>{amountError}</Text> : null}

            <View style={styles.amountChoices}>
              {[50, 100, 500, 1000].map((value) => {
                const chosen = amount.trim() === String(value)
                return (
                  <Pressable
                    key={value}
                    onPress={() => {
                      setAmount(String(value))
                      setAmountError('')
                    }}
                    disabled={saving}
                    accessibilityRole="button"
                    accessibilityLabel={'Set savings amount to ' + peso(value)}
                    accessibilityState={{ selected: chosen }}
                    style={[
                      styles.amountChoice,
                      {
                        borderColor: chosen ? colors.brand : colors.line,
                        backgroundColor: chosen ? colors.softGreen : colors.surface,
                      },
                    ]}
                  >
                    <Text style={[
                      styles.amountChoiceText,
                      { color: chosen ? colors.softGreenText : colors.muted },
                    ]}>₱{value.toLocaleString('en-PH')}</Text>
                  </Pressable>
                )
              })}
            </View>

            <View style={styles.fieldHeading}>
              <Text style={[styles.label, { color: colors.ink, marginTop: 0 }]}>Date</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Use today's date"
                onPress={() => {
                  setSavedOn(localSavingsDate(new Date()))
                  setDateError('')
                }}
                style={[styles.todayAction, { backgroundColor: colors.softGreen }]}
              >
                <Text style={[styles.todayActionText, { color: colors.softGreenText }]}>Today</Text>
              </Pressable>
            </View>
            <TextInput
              style={[
                styles.input,
                { color: colors.ink, borderColor: dateError ? colors.danger : colors.line, backgroundColor: colors.canvas },
              ]}
              value={savedOn}
              onChangeText={(value) => {
                setSavedOn(value)
                setDateError('')
              }}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.muted}
              maxLength={10}
              accessibilityLabel="Savings date"
            />
            {dateError ? <Text style={[styles.fieldError, { color: colors.danger }]}>{dateError}</Text> : null}

            <Text style={[styles.label, { color: colors.ink }]}>
              Note <Text style={[styles.optional, { color: colors.muted }]}>(optional)</Text>
            </Text>
            <TextInput
              style={[
                styles.input,
                { color: colors.ink, borderColor: noteError ? colors.danger : colors.line, backgroundColor: colors.canvas },
              ]}
              value={note}
              onChangeText={(value) => {
                setNote(value)
                setNoteError('')
              }}
              placeholder="Add a short note"
              placeholderTextColor={colors.muted}
              maxLength={500}
              accessibilityLabel="Savings note"
            />
            {noteError ? <Text style={[styles.fieldError, { color: colors.danger }]}>{noteError}</Text> : null}
            {formError ? (
              <View
                accessibilityRole="alert"
                style={[
                  styles.errorBox,
                  { backgroundColor: colors.softDanger, borderColor: colors.danger },
                ]}
              >
                <Text style={[styles.fieldError, { color: colors.danger, marginTop: 0 }]}>
                  {formError}
                </Text>
              </View>
            ) : null}

            <Pressable
              onPress={() => void submit()}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Add to savings"
              style={[styles.button, { backgroundColor: '#0f766e', opacity: saving ? 0.55 : 1 }]}
            >
              {saving ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <AppIcon name="add" color="#ffffff" size={19} />
              )}
              <Text style={styles.buttonText}>{saving ? 'Saving...' : 'Add to savings'}</Text>
            </Pressable>
          </View>

          <View style={[styles.card, styles.historyCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <View style={styles.historyHeadingRow}>
              <View style={styles.sectionHead}>
                <View style={[styles.sectionIcon, { backgroundColor: colors.pale }]}>
                  <AppIcon name="receipt" color={colors.brand} size={20} />
                </View>
                <Text style={[styles.heading, { color: colors.ink }]}>Savings history</Text>
              </View>
              <View style={[styles.countBadge, { backgroundColor: colors.pale }]}>
                <Text style={[styles.countText, { color: colors.muted }]}>{items.length}</Text>
              </View>
            </View>

            <View style={[styles.segment, { backgroundColor: colors.canvas }]}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: historyFilter === 'all' }}
                onPress={() => setHistoryFilter('all')}
                style={[
                  styles.segmentOption,
                  historyFilter === 'all' && { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1 },
                ]}
              >
                <Text style={[
                  styles.segmentText,
                  { color: historyFilter === 'all' ? colors.ink : colors.muted },
                ]}>All deposits</Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: historyFilter === 'month' }}
                onPress={() => setHistoryFilter('month')}
                style={[
                  styles.segmentOption,
                  historyFilter === 'month' && { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1 },
                ]}
              >
                <Text style={[
                  styles.segmentText,
                  { color: historyFilter === 'month' ? colors.ink : colors.muted },
                ]}>This month</Text>
              </Pressable>
            </View>

            {loading ? (
              <View style={styles.emptyState}>
                <ActivityIndicator color={colors.brand} />
              </View>
            ) : error ? (
              <View style={styles.emptyState}>
                <AppIcon name="warning" color={colors.danger} size={26} />
                <Text style={[styles.emptyTitle, { color: colors.danger }]}>{error}</Text>
                <Pressable onPress={() => void load()} accessibilityRole="button" style={styles.retryAction}>
                  <Text style={[styles.retryText, { color: colors.brand }]}>Try again</Text>
                </Pressable>
              </View>
            ) : visibleHistory.length === 0 ? (
              <View style={styles.emptyState}>
                <View style={[styles.emptyIcon, { backgroundColor: colors.softGreen }]}>
                  <AppIcon name="piggy-bank" color={colors.softGreenText} size={28} />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                  {historyFilter === 'month' ? 'No deposits this month' : 'No savings recorded yet'}
                </Text>
                <Text style={[styles.emptyDescription, { color: colors.muted }]}>
                  {historyFilter === 'month' ? monthName : 'Your first deposit will appear here'}
                </Text>
              </View>
            ) : (
              visibleHistory.map((item, index) => (
                <View
                  key={item.id}
                  style={[
                    styles.historyRow,
                    index > 0 && { borderTopWidth: 1, borderTopColor: colors.line },
                  ]}
                >
                  <View style={[styles.historyIcon, { backgroundColor: colors.softGreen }]}>
                    <AppIcon name="add" color={colors.softGreenText} size={19} />
                  </View>
                  <View style={styles.historyInfo}>
                    <Text style={[styles.historyDate, { color: colors.ink }]}>
                      {new Date(item.saved_on + 'T00:00:00').toLocaleDateString('en-PH', {
                        month: 'short', day: 'numeric', year: 'numeric',
                      })}
                    </Text>
                    {item.note ? (
                      <Text style={[styles.historyNote, { color: colors.muted }]} numberOfLines={2}>
                        {item.note}
                      </Text>
                    ) : (
                      <Text style={[styles.historyNote, { color: colors.muted }]}>Savings deposit</Text>
                    )}
                  </View>
                  <View style={styles.historyActions}>
                    <Text
                      style={[styles.historyAmount, { color: colors.softGreenText }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >
                      +{peso(item.amount)}
                    </Text>
                    <Pressable
                      onPress={() => confirmDelete(item)}
                      accessibilityRole="button"
                      accessibilityLabel={'Delete contribution ' + peso(item.amount)}
                      hitSlop={8}
                      style={styles.deleteAction}
                    >
                      <Text style={[styles.deleteText, { color: colors.danger }]}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 17, paddingBottom: 48, gap: 16 },
  heroCard: { borderRadius: 24, padding: 22, paddingTop: 20, overflow: 'hidden' },
  heroCircleLarge: {
    position: 'absolute', width: 210, height: 210, borderRadius: 105,
    backgroundColor: 'rgba(255,255,255,0.06)', right: -72, top: -90,
  },
  heroCircleSmall: {
    position: 'absolute', width: 140, height: 140, borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.04)', right: -44, bottom: -85,
  },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 23 },
  heroBadge: {
    height: 44, width: 44, borderRadius: 14, justifyContent: 'center',
    alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.16)',
  },
  heroTag: {
    paddingHorizontal: 10, paddingVertical: 7, borderRadius: 40,
    backgroundColor: 'rgba(255,255,255,0.12)', flexDirection: 'row', gap: 5, alignItems: 'center',
  },
  heroTagText: { color: '#e3fff5', fontSize: 10.5, fontWeight: '700' },
  heroEyebrow: { color: '#c4f4e5', fontSize: 10.5, letterSpacing: 1, fontWeight: '800' },
  heroAmount: { color: '#ffffff', fontSize: 34, fontWeight: '900', letterSpacing: -0.9, marginTop: 8 },
  heroSubtext: { color: '#d7f4e9', fontSize: 12, marginTop: 5 },
  heroDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.24)', marginTop: 23, marginBottom: 17 },
  heroStats: { flexDirection: 'row', alignItems: 'center' },
  heroStat: { flex: 1, gap: 7 },
  heroStatDivider: { height: 42, width: 1, backgroundColor: 'rgba(255,255,255,0.18)', marginHorizontal: 17 },
  heroStatLabel: { color: '#c4f4e5', fontSize: 11.5 },
  heroStatValue: { color: '#ffffff', fontSize: 17, fontWeight: '800' },
  card: { padding: 18, borderRadius: 21, borderWidth: 1 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  sectionIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sectionText: { flex: 1 },
  heading: { fontSize: 17, fontWeight: '800' },
  sectionSubtitle: { marginTop: 3, fontSize: 11.5 },
  label: { fontSize: 13, fontWeight: '700', marginTop: 20, marginBottom: 9 },
  optional: { fontSize: 12, fontWeight: '500' },
  amountField: {
    borderWidth: 1, borderRadius: 13, minHeight: 57, flexDirection: 'row',
    alignItems: 'center', paddingHorizontal: 15, gap: 10,
  },
  amountPrefix: { fontSize: 21, fontWeight: '800' },
  amountInput: { flex: 1, fontSize: 20, fontWeight: '800', paddingVertical: 9 },
  amountChoices: { flexDirection: 'row', gap: 7, marginTop: 10, flexWrap: 'wrap' },
  amountChoice: {
    flexGrow: 1, minWidth: 62, borderWidth: 1, borderRadius: 10,
    paddingVertical: 10, paddingHorizontal: 10, alignItems: 'center',
  },
  amountChoiceText: { fontSize: 12, fontWeight: '700' },
  fieldHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, marginBottom: 9 },
  todayAction: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  todayActionText: { fontSize: 11.5, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 13, fontSize: 14.5, minHeight: 49 },
  fieldError: { fontSize: 12, lineHeight: 18, marginTop: 6, fontWeight: '600' },
  errorBox: { borderWidth: 1, borderRadius: 11, padding: 12, marginTop: 14 },
  button: {
    paddingVertical: 16, borderRadius: 13, alignItems: 'center',
    justifyContent: 'center', marginTop: 21, flexDirection: 'row', gap: 8, minHeight: 52,
  },
  buttonText: { color: '#ffffff', fontWeight: '800', fontSize: 15 },
  historyCard: { paddingBottom: 5 },
  historyHeadingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  countBadge: { minWidth: 30, borderRadius: 40, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 5 },
  countText: { fontSize: 11, fontWeight: '800' },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 12, marginTop: 19, marginBottom: 13 },
  segmentOption: {
    flex: 1, paddingVertical: 9, borderRadius: 9,
    justifyContent: 'center', alignItems: 'center', borderColor: 'transparent',
  },
  segmentText: { fontSize: 12.5, fontWeight: '700' },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 15 },
  historyIcon: { width: 38, height: 38, borderRadius: 13, justifyContent: 'center', alignItems: 'center' },
  historyInfo: { flex: 1, minWidth: 0 },
  historyDate: { fontSize: 13.5, fontWeight: '800' },
  historyNote: { fontSize: 11.5, marginTop: 5, lineHeight: 16 },
  historyActions: { alignItems: 'flex-end', maxWidth: '42%' },
  historyAmount: { fontSize: 14, fontWeight: '800' },
  deleteAction: { paddingVertical: 8, paddingLeft: 14, marginTop: 1 },
  deleteText: { fontSize: 11.5, fontWeight: '700' },
  emptyState: { paddingVertical: 28, alignItems: 'center', gap: 8 },
  emptyIcon: { width: 62, height: 62, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 13.5, fontWeight: '800', textAlign: 'center' },
  emptyDescription: { fontSize: 12, textAlign: 'center' },
  retryAction: { paddingVertical: 8, paddingHorizontal: 12 },
  retryText: { fontSize: 12.5, fontWeight: '800' },
})
