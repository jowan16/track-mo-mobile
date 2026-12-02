import { useAppTheme } from '@/context/ThemeContext'
import { useAuth } from '@/context/AuthContext'
import { UserPageHeader } from '@/components/user-navigation'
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
  }

  const [items, setItems] = useState<SavingsContribution[]>([])
  const [amount, setAmount] = useState('')
  const [savedOn, setSavedOn] = useState(localSavingsDate(new Date()))
  const [note, setNote] = useState('')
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
      <UserPageHeader
        title="Savings"
        subtitle="Keep what you save across months."
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />
        }
        contentContainerStyle={styles.content}
      >
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.eyebrow, { color: colors.muted }]}>TOTAL RECORDED SAVINGS</Text>
          <Text style={[styles.total, { color: colors.brand }]}>{peso(totalSaved)}</Text>
          <Text style={[styles.helper, { color: colors.muted }]}>
            Your total keeps growing when you add contributions. It does not reset in a new month.
          </Text>
          <View style={[styles.separator, { backgroundColor: colors.line }]} />
          <Text style={[styles.eyebrow, { color: colors.muted }]}>ADDED THIS MONTH</Text>
          <Text style={[styles.monthAmount, { color: colors.ink }]}>{peso(savedThisMonth)}</Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.heading, { color: colors.ink }]}>Add savings</Text>
          <Text style={[styles.helper, { color: colors.muted }]}>
            Record money you set aside, not money you spent.
          </Text>
          <Text style={[styles.label, { color: colors.ink }]}>Amount (₱)</Text>
          <TextInput
            style={[styles.input, { color: colors.ink, borderColor: amountError ? colors.danger : colors.line, backgroundColor: colors.canvas }]}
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
          {amountError ? (
            <Text style={[styles.fieldError, { color: colors.danger }]}>{amountError}</Text>
          ) : null}
          <Text style={[styles.label, { color: colors.ink }]}>Date (YYYY-MM-DD)</Text>
          <TextInput
            style={[styles.input, { color: colors.ink, borderColor: dateError ? colors.danger : colors.line, backgroundColor: colors.canvas }]}
            value={savedOn}
            onChangeText={(value) => {
              setSavedOn(value)
              setDateError('')
            }}
            autoCapitalize="none"
            placeholder="2026-12-02"
            placeholderTextColor={colors.muted}
            maxLength={10}
            accessibilityLabel="Savings date"
          />
          {dateError ? (
            <Text style={[styles.fieldError, { color: colors.danger }]}>{dateError}</Text>
          ) : null}
          <Text style={[styles.label, { color: colors.ink }]}>Note (optional)</Text>
          <TextInput
            style={[styles.input, { color: colors.ink, borderColor: noteError ? colors.danger : colors.line, backgroundColor: colors.canvas }]}
            value={note}
            onChangeText={(value) => {
              setNote(value)
              setNoteError('')
            }}
            placeholder="Why are you saving?"
            placeholderTextColor={colors.muted}
            maxLength={500}
            accessibilityLabel="Savings note"
          />
          {noteError ? (
            <Text style={[styles.fieldError, { color: colors.danger }]}>{noteError}</Text>
          ) : null}
          {formError ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.errorBox,
                { backgroundColor: dark ? '#402725' : '#fff0ef', borderColor: dark ? '#75423e' : '#f3c3bf' },
              ]}
            >
              <Text style={{ color: colors.danger, fontSize: 12.5, lineHeight: 18 }}>
                {formError}
              </Text>
            </View>
          ) : null}
          <Pressable
            onPress={() => void submit()}
            disabled={saving}
            accessibilityRole="button"
            style={[styles.button, { backgroundColor: '#0f766e', opacity: saving ? 0.55 : 1 }]}
          >
            <Text style={styles.buttonText}>{saving ? 'Saving...' : 'Add to savings'}</Text>
          </Pressable>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.heading, { color: colors.ink }]}>Savings history</Text>
          {loading ? (
            <ActivityIndicator color={colors.brand} />
          ) : error ? (
            <Text style={{ color: dark ? '#ff8178' : '#b42318' }}>{error}</Text>
          ) : items.length === 0 ? (
            <Text style={[styles.helper, { color: colors.muted }]}>
              No savings contributions yet. Add your first one above.
            </Text>
          ) : (
            items.map((item) => (
              <View key={item.id} style={[styles.historyRow, { borderTopColor: colors.line }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.historyAmount, { color: colors.ink }]}>{peso(item.amount)}</Text>
                  <Text style={[styles.helper, { color: colors.muted }]}>
                    {item.saved_on}{item.note ? ' · ' + item.note : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => confirmDelete(item)}
                  accessibilityRole="button"
                  accessibilityLabel={'Delete contribution ' + peso(item.amount)}
                  style={{ padding: 8 }}
                >
                  <Text style={{ color: dark ? '#ff8178' : '#b42318', fontWeight: '700' }}>Delete</Text>
                </Pressable>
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
  content: { padding: 16, paddingBottom: 40, gap: 16 },
  card: { padding: 18, borderRadius: 16, borderWidth: 1 },
  eyebrow: { fontSize: 11, letterSpacing: 1.1, fontWeight: '800' },
  total: { fontSize: 30, fontWeight: '900', marginTop: 8 },
  monthAmount: { fontSize: 22, fontWeight: '800', marginTop: 6 },
  heading: { fontSize: 17, fontWeight: '800', marginBottom: 8 },
  label: { fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 7 },
  helper: { fontSize: 12.5, lineHeight: 19 },
  input: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 12, fontSize: 15 },
  fieldError: { fontSize: 12, lineHeight: 17, marginTop: 6, fontWeight: '600' },
  errorBox: { borderWidth: 1, borderRadius: 10, padding: 11, marginTop: 14 },
  button: { paddingVertical: 15, borderRadius: 12, alignItems: 'center', marginTop: 18 },
  buttonText: { color: '#ffffff', fontWeight: '800', fontSize: 15 },
  separator: { height: 1, marginVertical: 14 },
  historyRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, paddingVertical: 12 },
  historyAmount: { fontSize: 15, fontWeight: '800' },
})
