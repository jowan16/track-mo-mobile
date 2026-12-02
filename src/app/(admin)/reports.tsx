// ui-polish: type-scale
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import * as Print from 'expo-print'
import * as Sharing from 'expo-sharing'
import * as FileSystem from 'expo-file-system/legacy'

import { AdminShell, adminColors } from '@/components/admin/AdminShell'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/services/supabase'
import { escapeHtml as escapeAdminReportHtml } from '@/utils/adminHelpers'
import {
  categorySummariesFromQuery,
  registeredAccountCount,
  reportStatsFromRpc,
  topCategoriesFromRpc,
  userGrowthFromRpc,
  type GrowthPoint,
  type CategorySummary,
  type ReportStats,
  type TopCategory,
} from '@/utils/adminDashboardCounts'

type Period = 'this' | 'last' | 'year'
type Growth = GrowthPoint
type Category = CategorySummary

function manilaDateParts() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return { year: value('year'), month: value('month') - 1, day: value('day') }
}

function dateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function addCalendarDays(year: number, month: number, day: number, amount: number) {
  const date = new Date(Date.UTC(year, month, day + amount))
  return dateKey(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

function formatReportDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, day, 12)))
}

export default function AdminReportsScreen() {
  const { profile } = useAuth()
  const [period, setPeriod] = useState<Period>('this')
  const [stats, setStats] = useState<ReportStats | null>(null)
  const [top, setTop] = useState<TopCategory[]>([])
  const [growth, setGrowth] = useState<Growth[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [totalUsers, setTotalUsers] = useState<number | null>(null)
  const [reportReady, setReportReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const retryLock = useRef(false)

  const today = manilaDateParts()
  const year = today.year
  const month = today.month
  const { start, end } = useMemo(() => {
    const firstOfThisMonth = dateKey(year, month, 1)
    const todayExclusive = addCalendarDays(year, month, today.day, 1)

    if (period === 'year') {
      return { start: dateKey(year, 0, 1), end: todayExclusive }
    }
    if (period === 'last') {
      const previousMonth = new Date(Date.UTC(year, month - 1, 1))
      return {
        start: dateKey(previousMonth.getUTCFullYear(), previousMonth.getUTCMonth(), 1),
        end: firstOfThisMonth,
      }
    }
    return { start: firstOfThisMonth, end: todayExclusive }
  }, [period, year, month, today.day])

  useEffect(() => {
    let active = true
    const load = async () => {
      retryLock.current = false
      setLoading(true)
      setError('')
      setReportReady(false)
      setStats(null)
      setTotalUsers(null)
      setTop([])
      setGrowth([])
      setCategories([])
      try {
        const [s, t, g, c, accountStats] = await Promise.all([
          supabase.rpc('admin_period_stats', { p_start: start, p_end: end }),
          supabase.rpc('admin_top_categories', { p_start: start, p_end: end }),
          supabase.rpc('admin_user_growth'),
          supabase.from('categories').select('id, name, icon, color'),
          supabase.rpc('admin_stats'),
        ])
        if (!active) return
        const failure = s.error || t.error || g.error || c.error || accountStats.error
        if (failure) {
          setError(failure.message)
        } else {
          const reportStats = reportStatsFromRpc(s.data)
          const accountCount = registeredAccountCount(accountStats.data)
          const topCategories = topCategoriesFromRpc(t.data)
          const growthPoints = userGrowthFromRpc(g.data)
          const categorySummaries = categorySummariesFromQuery(c.data)
          if (reportStats === null || accountCount === null || topCategories === null || growthPoints === null || categorySummaries === null) {
            setError('Unable to load system reports. The server returned invalid report data.')
          } else {
            setStats(reportStats)
            setTop(topCategories)
            setGrowth(growthPoints)
            setCategories(categorySummaries)
            setTotalUsers(accountCount)
            setReportReady(true)
          }
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load system reports.')
      } finally {
        if (active) {
          setLoading(false)
          retryLock.current = false
        }
      }
    }
    void load()
    return () => { active = false }
  }, [start, end, retryCount])

  const retryReport = () => {
    if (loading || retryLock.current) return
    retryLock.current = true
    setRetryCount((value) => value + 1)
  }

  const categoryById = new Map(categories.map((category) => [category.id, category]))
  const cards = stats ? [
    { label: 'New users', value: stats.new_users },
    { label: 'Expenses recorded', value: stats.expenses_count },
    { label: 'Active users', value: stats.active_users },
  ] : []
  const maxGrowth = Math.max(1, ...growth.map((item) => item.total))

  const exportCsv = async () => {
    if (!reportReady || !stats || totalUsers === null || exporting) return
    setExporting('csv')
    try {
      const inclusiveEnd = addCalendarDays(
        Number(end.slice(0, 4)),
        Number(end.slice(5, 7)) - 1,
        Number(end.slice(8, 10)),
        -1,
      )
      const generatedAt = new Intl.DateTimeFormat('en-PH', {
        timeZone: 'Asia/Manila',
        dateStyle: 'long',
        timeStyle: 'short',
      }).format(new Date())
      const categoryUsageTotal = top.reduce((sum, item) => sum + Number(item.uses || 0), 0)
      const rows: (string | number)[][] = [
        ['TRACK MO, PAKE KO!'],
        ['SYSTEM REPORT'],
        ['Reporting period', `${formatReportDate(start)} - ${formatReportDate(inclusiveEnd)}`],
        ['Filter', period === 'this' ? 'This Month' : period === 'last' ? 'Last Month' : 'This Year'],
        ['Date generated', `${generatedAt} (Philippine Time)`],
        ['Generated by', profile?.full_name || 'Administrator'],
        [],
        ['SYSTEM OVERVIEW'],
        ['Metric', 'Value'],
        ['Total registered user accounts', totalUsers],
        ['Active user accounts', stats.active_users],
        [period === 'this' ? 'New users this month' : period === 'last' ? 'New users last month' : 'New users this year', stats.new_users],
        [period === 'this' ? 'Expenses recorded this month' : period === 'last' ? 'Expenses recorded last month' : 'Expenses recorded this year', stats.expenses_count],
        [],
        ['USER GROWTH STATISTICS'],
        ['Month', 'Cumulative regular-user profiles'],
        ...growth.map((item) => [item.label, item.total]),
        [],
        ['EXPENSE STATISTICS'],
        ['Metric', 'Count'],
        [period === 'this' ? 'Expenses recorded this month' : period === 'last' ? 'Expenses recorded last month' : 'Expenses recorded this year', stats.expenses_count],
        ['Note', 'Non-archived system-wide expense records. Individual transaction details are not included.'],
        [],
        ['MOST USED EXPENSE CATEGORIES'],
        ['Category', 'Usage count', 'Share of top five'],
        ...top.map((item) => [
          categoryById.get(item.category_id)?.name ?? 'Category',
          item.uses,
          categoryUsageTotal > 0 ? `${((item.uses / categoryUsageTotal) * 100).toFixed(1)}%` : '0.0%',
        ]),
        [],
        ['SUMMARY AND OBSERVATIONS'],
        ['Observation', totalUsers === 0 ? 'No registered user records were found.' : `The system has ${totalUsers} registered user account(s), of which ${stats.active_users} are currently active.`],
        ['Observation', stats.expenses_count === 0 ? 'No expenses were recorded during the selected reporting period.' : `${stats.expenses_count} expense record(s) were recorded during the selected reporting period.`],
        ['Observation', top.length === 0 ? 'There is no category usage data for the selected reporting period.' : `The most frequently used category is ${categoryById.get(top[0].category_id)?.name ?? 'Category'} with ${top[0].uses} use(s).`],
        [],
        ['Track Mo, Pake Ko! - System Generated Report'],
        ['All figures are aggregated system-wide statistics.'],
      ]
      const csv = rows
        .map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\\r\\n')
      if (!FileSystem.cacheDirectory) throw new Error('File storage is unavailable.')
      const uri = `${FileSystem.cacheDirectory}trackmo-system-report-${start}-to-${inclusiveEnd}.csv`
      await FileSystem.writeAsStringAsync(uri, csv, { encoding: FileSystem.EncodingType.UTF8 })
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'text/csv', dialogTitle: 'Share system report CSV' })
      } else {
        Alert.alert('CSV created', 'The CSV report was saved successfully.')
      }
    } catch (err) {
      Alert.alert('CSV export failed', err instanceof Error ? err.message : 'Unable to export CSV.')
    } finally {
      setExporting(null)
    }
  }

  const exportPdf = async () => {
    if (!reportReady || !stats || totalUsers === null || exporting) return
    setExporting('pdf')
    try {
      const inclusiveEnd = addCalendarDays(
        Number(end.slice(0, 4)),
        Number(end.slice(5, 7)) - 1,
        Number(end.slice(8, 10)),
        -1,
      )
      const generatedAt = new Intl.DateTimeFormat('en-PH', {
        timeZone: 'Asia/Manila',
        dateStyle: 'long',
        timeStyle: 'short',
      }).format(new Date())
      const categoryUsageTotal = top.reduce((sum, item) => sum + Number(item.uses || 0), 0)
      const categoryRows = top.map((item) => {
        const name = categoryById.get(item.category_id)?.name ?? 'Category'
        const percentage = categoryUsageTotal > 0 ? (item.uses / categoryUsageTotal) * 100 : 0
        return `<tr><td>${escapeAdminReportHtml(name)}</td><td class="number">${item.uses.toLocaleString()}</td><td class="number">${percentage.toFixed(1)}%</td></tr>`
      }).join('')
      const growthRows = growth.map((item) =>
        `<tr><td>${escapeAdminReportHtml(item.label)}</td><td class="number">${item.total.toLocaleString()}</td></tr>`,
      ).join('')
      const newUserLabel = period === 'this' ? 'New users this month' : period === 'last' ? 'New users last month' : 'New users this year'
      const expenseLabel = period === 'this' ? 'Expenses recorded this month' : period === 'last' ? 'Expenses recorded last month' : 'Expenses recorded this year'
      const activeLabel = 'Active users (current)'
      const observations = [
        totalUsers === 0 ? 'No registered user records were found.' : `The system has ${totalUsers.toLocaleString()} registered user account(s), of which ${stats.active_users.toLocaleString()} are currently active.`,
        stats.expenses_count === 0 ? 'No expenses were recorded during the selected reporting period.' : `${stats.expenses_count.toLocaleString()} expense record(s) were recorded during the selected reporting period.`,
        top.length === 0 ? 'There is no category usage data for the selected reporting period.' : `The most frequently used category is ${categoryById.get(top[0].category_id)?.name ?? 'Category'} with ${top[0].uses.toLocaleString()} use(s).`,
      ]
      const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
        @page{size:A4;margin:18mm 16mm 20mm}body{font-family:Arial,sans-serif;color:#14201C;font-size:11px;line-height:1.5}
        h1{color:#0F766E;font-size:23px;margin:0}h2{font-size:15px;margin:22px 0 8px;color:#14201C}
        .eyebrow{color:#4B5754;font-size:10px;letter-spacing:2px;font-weight:bold;margin:0 0 6px}
        .subtitle{color:#4B5754;margin:4px 0 16px}.meta{background:#F6F7F5;padding:12px;border-radius:8px}
        .meta p{margin:3px 0}.cards{width:100%;border-collapse:separate;border-spacing:7px 0;margin:14px 0}
        .cards td{background:#F6F7F5;border:0;padding:12px;width:33%;vertical-align:top}
        .metric{font-size:22px;font-weight:bold;color:#0F766E}.metric-label{font-size:9px;color:#4B5754}
        table.data{width:100%;border-collapse:collapse;margin:8px 0 14px}
        .data td,.data th{padding:8px;border-bottom:1px solid #E4E8E5;text-align:left}
        .data th{background:#F1F5F3;color:#30413A;font-size:10px}
        .number{text-align:right!important;font-variant-numeric:tabular-nums}
        .note{background:#F8FAF9;border-left:3px solid #0F766E;padding:10px 12px;margin:7px 0}
        .muted{color:#4B5754;font-size:9px}.footer{border-top:1px solid #E4E8E5;margin-top:28px;padding-top:9px;color:#4B5754;font-size:9px}
        tr{page-break-inside:avoid}
      </style></head><body>
        <p class="eyebrow">TRACK MO, PAKE KO!</p><h1>System Report</h1>
        <p class="subtitle">Administrative overview of system-wide usage and activity</p>
        <div class="meta">
          <p><strong>Reporting period:</strong> ${escapeAdminReportHtml(formatReportDate(start))} – ${escapeAdminReportHtml(formatReportDate(inclusiveEnd))}</p>
          <p><strong>Filter:</strong> ${period === 'this' ? 'This Month' : period === 'last' ? 'Last Month' : 'This Year'}</p>
          <p><strong>Date generated:</strong> ${escapeAdminReportHtml(generatedAt)} (Philippine Time)</p>
          <p><strong>Generated by:</strong> ${escapeAdminReportHtml(profile?.full_name || 'Administrator')}</p>
        </div>

        <h2>1. System Overview</h2>
        <table class="cards"><tr>
          <td><div class="metric">${totalUsers.toLocaleString()}</div><div class="metric-label">Total registered user accounts</div></td>
          <td><div class="metric">${stats.active_users.toLocaleString()}</div><div class="metric-label">${activeLabel}</div></td>
          <td><div class="metric">${stats.new_users.toLocaleString()}</div><div class="metric-label">${newUserLabel}</div></td>
        </tr></table>
        <div class="note"><strong>${stats.expenses_count.toLocaleString()}</strong> ${expenseLabel.toLowerCase()}.</div>

        <h2>2. User Growth Statistics</h2>
        <p class="muted">Cumulative regular-user profiles by month over the last six months.</p>
        ${growthRows ? `<table class="data"><tr><th>Month</th><th class="number">Regular-user profiles</th></tr>${growthRows}</table>` : '<p class="muted">No user growth data available.</p>'}

        <h2>3. Expense Statistics</h2>
        <table class="data"><tr><th>Metric</th><th class="number">Count</th></tr>
          <tr><td>${escapeAdminReportHtml(expenseLabel)}</td><td class="number">${stats.expenses_count.toLocaleString()}</td></tr>
        </table>
        <p class="muted">Expense statistics represent non-archived system records within the selected date range. Individual transaction details are not included.</p>

        <h2>4. Most Used Expense Categories</h2>
        <p class="muted">Top five categories by usage. Share is calculated from the displayed top-five category counts.</p>
        ${categoryRows ? `<table class="data"><tr><th>Category</th><th class="number">Usage count</th><th class="number">Share of top five</th></tr>${categoryRows}</table>` : '<p class="muted">No category usage data for this reporting period.</p>'}

        <h2>5. Summary and Observations</h2>
        ${observations.map((item) => `<p class="note">${escapeAdminReportHtml(item)}</p>`).join('')}

        <div class="footer">
          <strong>Track Mo, Pake Ko! — System Generated Report</strong><br>
          Prepared by: ${escapeAdminReportHtml(profile?.full_name || 'Administrator')}<br>
          Generated: ${escapeAdminReportHtml(generatedAt)} · All figures are aggregated system-wide statistics.
        </div>
      </body></html>`
      const file = await Print.printToFileAsync({ html })
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'Share system report PDF' })
      } else {
        await Share.share({ message: `System report PDF created: ${file.uri}` })
      }
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Unable to export report.')
    } finally {
      setExporting(null)
    }
  }

  return (
    <AdminShell title="System reports" subtitle="Review system-wide user activity and category usage.">
      <View style={styles.periodRow}>
        {([
          ['this', 'This month'],
          ['last', 'Last month'],
          ['year', 'This year'],
        ] as [Period, string][]).map(([value, label]) => (
          <Pressable accessibilityRole="button" key={value} onPress={() => setPeriod(value)} style={[styles.periodButton, period === value && styles.periodActive]}>
            <Text style={[styles.periodText, period === value && styles.periodTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? <ActivityIndicator color={adminColors.primary} style={{ margin: 30 }} /> : null}
      {error ? (
        <View>
          <Text style={styles.error}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry system reports"
            style={styles.retryButton}
            onPress={retryReport}
            disabled={loading}
          >
            <Text style={styles.exportText}>{loading ? 'Retrying…' : 'Retry'}</Text>
          </Pressable>
        </View>
      ) : null}

      {!loading && !error && reportReady && stats ? (
        <>
          <View style={styles.statGrid}>
            {cards.map((card) => (
              <View key={card.label} style={styles.statCard}>
                <Text style={styles.statLabel}>{card.label}</Text>
                <Text style={styles.statValue}>{card.value.toLocaleString()}</Text>
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>User growth</Text>
            <Text style={styles.sectionHint}>Cumulative regular-user profiles over the last six months.</Text>
            {growth.length === 0 ? <Text style={styles.empty}>No growth data available.</Text> : growth.map((item) => (
              <View key={item.label} style={styles.growthRow}>
                <Text style={styles.growthLabel}>{item.label}</Text>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${Math.max(3, (item.total / maxGrowth) * 100)}%` }]} />
                </View>
                <Text style={styles.growthValue}>{item.total}</Text>
              </View>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Most used categories</Text>
            {top.length === 0 ? <Text style={styles.empty}>No data for the selected period.</Text> : top.map((item, index) => {
              const category = categoryById.get(item.category_id)
              return (
                <View key={item.category_id} style={styles.topRow}>
                  <View style={[styles.rank, { backgroundColor: category?.color || adminColors.primary }]}>
                    <Text style={styles.rankText}>{index + 1}</Text>
                  </View>
                  <Text style={styles.topName}>{category?.name || 'Category'}</Text>
                  <Text style={styles.topUses}>{item.uses.toLocaleString()} uses</Text>
                </View>
              )
            })}
          </View>

          <View style={styles.exportRow}>
            <Pressable accessibilityRole="button" style={styles.exportButton} onPress={exportPdf} disabled={loading || exporting !== null || !reportReady || !stats || totalUsers === null}>
              <Text style={styles.exportText}>{exporting === 'pdf' ? 'Preparing PDF…' : 'Export PDF'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={[styles.exportButton, styles.csvButton]} onPress={exportCsv} disabled={loading || exporting !== null || !reportReady || !stats || totalUsers === null}>
              <Text style={styles.exportText}>{exporting === 'csv' ? 'Preparing CSV…' : 'Export CSV'}</Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </AdminShell>
  )
}

const styles = StyleSheet.create({
  periodRow: { flexDirection: 'row', gap: 6, backgroundColor: '#E4ECE9', padding: 4, borderRadius: 10 },
  periodButton: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 8 },
  periodActive: { backgroundColor: '#FFFFFF' },
  periodText: { color: adminColors.muted, fontSize: 12, fontWeight: '700' },
  periodTextActive: { color: adminColors.primary },
  exportRow: { flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'center', gap: 8 },
  exportButton: { backgroundColor: adminColors.primary, borderRadius: 9, paddingHorizontal: 13, paddingVertical: 10 },
  csvButton: { backgroundColor: '#30413A' },
  exportText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' },
  retryButton: { alignSelf: 'flex-start', marginTop: 8, backgroundColor: adminColors.primary, borderRadius: 9, paddingHorizontal: 13, paddingVertical: 10 },
  error: { color: adminColors.danger, backgroundColor: '#FEECEC', padding: 11, borderRadius: 9, fontSize: 12.5 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  statCard: { flexGrow: 1, flexBasis: '30%', minWidth: 100, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: adminColors.border, borderRadius: 12, padding: 10, minHeight: 90 },
  statLabel: { color: adminColors.muted, fontSize: 11, fontWeight: '700' },
  statValue: { color: adminColors.text, fontSize: 23, fontWeight: '900', marginTop: 13 },
  section: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: adminColors.border, borderRadius: 13, padding: 14 },
  sectionTitle: { color: adminColors.text, fontSize: 15, fontWeight: '900' },
  sectionHint: { color: adminColors.muted, fontSize: 12, marginTop: 4, marginBottom: 12 },
  empty: { color: adminColors.muted, fontSize: 12.5, textAlign: 'center', paddingVertical: 16 },
  growthRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
  growthLabel: { color: adminColors.muted, width: 45, fontSize: 12 },
  barTrack: { flex: 1, height: 9, backgroundColor: '#EAF1EE', borderRadius: 10, overflow: 'hidden' },
  barFill: { height: 9, backgroundColor: adminColors.primary, borderRadius: 10 },
  growthValue: { color: adminColors.text, width: 28, textAlign: 'right', fontSize: 12, fontWeight: '800' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12 },
  rank: { width: 25, height: 25, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rankText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' },
  topName: { flex: 1, color: adminColors.text, fontSize: 12.5, fontWeight: '800' },
  topUses: { color: adminColors.muted, fontSize: 12 },
})
