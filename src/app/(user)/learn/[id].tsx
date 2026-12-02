import { AppIcon } from '@/components/AppIcon'
// ui-polish: type-scale
import { useAppTheme } from '@/context/ThemeContext'
import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { UserPageHeader } from '@/components/user-navigation'
import { SafeAreaView } from 'react-native-safe-area-context'
import { supabase } from '@/services/supabase'

type Lesson = {
  id: number
  topic: string
  title: string
  body: string
  sort_order: number
}

const LIGHT_C = {
  bg: '#f6f7f5',
  card: '#ffffff',
  ink: '#14201c',
  muted: '#64716c',
  line: '#e4e8e5',
  brand: '#0f766e',
  soft: '#e8f5f1',
}
function getC(dark: boolean) { return dark ? {
  bg: '#101a18',
  card: '#1b2a26',
  ink: '#edf5f1',
  muted: '#a9b8b1',
  line: '#30413a',
  brand: '#55c6b0',
  soft: '#203d36',
} : LIGHT_C }


const resources: Record<string, string> = {
  budgeting: 'https://filiapp.treasury.gov.ph/budgeting.html',
  saving: 'https://www.bsp.gov.ph/Pages/InclusiveFinance/FinancialEducationLearningModules.aspx',
  investing: 'https://appointment.sec.gov.ph/investors-education-and-information/investment-101/',
  borrowing: 'https://www.bsp.gov.ph/Pages/InclusiveFinance/FinancialEducationLearningModules.aspx',
  insurance: 'https://www.insurance.gov.ph/',
  safety: 'https://www.bsp.gov.ph/Pages/InclusiveFinance/FinEdConsumerProtectionCampaigns1.aspx',
}

const topicNames: Record<string, string> = {
  budgeting: 'Budgeting',
  saving: 'Saving',
  borrowing: 'Borrowing',
  investing: 'Investing',
  insurance: 'Insurance',
  safety: 'Financial safety',
}

export default function LessonDetailScreen() {
  const { resolvedTheme } = useAppTheme()
  const dark = resolvedTheme === 'dark'
  const C = getC(dark)
  const styles = makeStyles(dark, C)

  const { id } = useLocalSearchParams<{ id: string }>()
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [lesson, setLesson] = useState<Lesson | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    const load = async () => {
      const { data, error: queryError } = await supabase
        .from('lessons')
        .select('*')
        .order('sort_order', { ascending: true })

      if (!active) return

      if (queryError) {
        setError(queryError.message)
      } else {
        const all = (data || []) as Lesson[]
        setLessons(all)
        const selected = all.find((item) =>
          String(item.id) === id || item.topic === id,
        )
        setLesson(selected || null)
      }
      setLoading(false)
    }

    load()
    return () => { active = false }
  }, [id])

  const openResource = async () => {
    const url = resources[lesson?.topic || '']
    if (!url) return
    try {
      await Linking.openURL(url)
    } catch {
      Alert.alert('Unable to open link', 'Please try again later.')
    }
  }

  const topicLessons = lessons.filter((item) => item.topic === id)
  const topicLabel = lesson ? (topicNames[lesson.topic] || lesson.topic) : ''

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <UserPageHeader title="Learning lesson" subtitle="Financial Literacy" />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
          accessibilityRole="button"
          accessibilityLabel="Back to topics"
        >
          <AppIcon name="back" color={C.brand} size={16} />
          <Text style={styles.backText}>Back to Topics</Text>
        </Pressable>

        {loading ? (
          <ActivityIndicator size="large" color={C.brand} style={styles.loading} />
        ) : error ? (
          <View style={styles.card}>
            <Text style={styles.error}>Unable to load lesson: {error}</Text>
          </View>
        ) : lesson ? (
          <>
            <View style={styles.lessonHeading}>
              <View style={styles.topicPill}>
                <View style={styles.topicDot} />
                <Text style={styles.topicLabel}>{topicLabel}</Text>
              </View>
              <Text style={styles.lessonTitle}>{lesson.title}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.body}>{lesson.body}</Text>
            </View>

            <Pressable
              onPress={openResource}
              style={({ pressed }) => [styles.resourceButton, pressed && styles.resourceButtonPressed]}
              accessibilityRole="link"
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.resourceText}>Read more from an official resource</Text>
                <AppIcon name="external" color={styles.resourceText.color} size={16} />
              </View>
            </Pressable>

            <View style={styles.disclaimer}>
              <Text style={styles.disclaimerTitle}>Educational disclaimer</Text>
              <Text style={styles.disclaimerText}>
                For education only. This is not financial advice.
              </Text>
            </View>

            {topicLessons.length > 1 ? (
              <View style={[styles.card, styles.relatedCard]}>
                <Text style={styles.relatedTitle}>More lessons in this topic</Text>
                {topicLessons.filter((item) => item.id !== lesson.id).map((item) => (
                  <Pressable
                    key={item.id}
                    style={styles.related}
                    onPress={() => router.replace({
                      pathname: '/(user)/learn/[id]' as any,
                      params: { id: String(item.id) },
                    })}
                    accessibilityRole="button"
                  >
                    <Text style={styles.relatedText}>{item.title}</Text>
                    <AppIcon name="forward" color={C.muted} />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </>
        ) : (
          <View style={styles.card}>
            <Text style={styles.emptyTitle}>Lessons coming soon</Text>
            <Text style={styles.emptyText}>
              There are no published lessons for {topicNames[id || ''] || 'this topic'} yet.
              Please check back later.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

function makeStyles(dark: boolean, C: ReturnType<typeof getC>) { return StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 42,
  },
  backButton: {
    minHeight: 44,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 7,
    marginBottom: 16,
    borderRadius: 11,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    gap: 7,
  },
  backButtonPressed: { opacity: 0.72 },
  backText: { color: C.brand, fontSize: 14, fontWeight: '800' },
  lessonHeading: {
    backgroundColor: C.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: C.line,
    paddingHorizontal: 18,
    paddingVertical: 19,
    marginBottom: 14,
  },
  topicPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    backgroundColor: C.soft,
    gap: 7,
    marginBottom: 11,
  },
  topicDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.brand },
  topicLabel: {
    color: C.brand,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '900',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  lessonTitle: {
    color: C.ink,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '900',
    letterSpacing: -0.35,
    flexShrink: 1,
  },
  loading: { marginTop: 42, marginBottom: 24 },
  card: {
    backgroundColor: C.card,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: C.line,
    padding: 17,
    marginBottom: 13,
  },
  body: { color: C.ink, fontSize: 15, lineHeight: 26 },
  resourceButton: {
    minHeight: 48,
    backgroundColor: C.brand,
    borderRadius: 12,
    paddingHorizontal: 15,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 5,
  },
  resourceButtonPressed: { opacity: 0.82 },
  resourceText: { color: (dark ? '#1b2a26' : '#ffffff'), fontWeight: '800', fontSize: 14, textAlign: 'center' },
  disclaimer: {
    backgroundColor: (dark ? '#3b3020' : '#fff7e8'),
    borderRadius: 13,
    padding: 15,
    marginTop: 9,
    marginBottom: 13,
  },
  disclaimerTitle: { color: (dark ? '#f5c56d' : '#80530c'), fontWeight: '800', fontSize: 14 },
  disclaimerText: { color: (dark ? '#c7b48b' : '#765f39'), fontSize: 13, lineHeight: 18, marginTop: 5 },
  relatedCard: { marginTop: 2 },
  relatedTitle: { color: C.ink, fontSize: 15, fontWeight: '800', marginBottom: 8 },
  related: {
    minHeight: 48,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: C.line,
    gap: 12,
  },
  relatedText: { color: C.ink, fontSize: 14, lineHeight: 19, fontWeight: '600', flex: 1, minWidth: 0 },
  error: { color: (dark ? '#ff8178' : '#b42318'), fontSize: 14, lineHeight: 20 },
  emptyTitle: { color: C.ink, fontSize: 17, fontWeight: '800' },
  emptyText: { color: C.muted, fontSize: 14, lineHeight: 20, marginTop: 7 },
}) }
