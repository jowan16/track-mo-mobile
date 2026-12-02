import { supabase } from '@/services/supabase'

export type SavingsContribution = {
  id: string
  user_id: string
  amount: number
  saved_on: string
  note: string | null
  created_at: string
}

const SELECT_COLUMNS = 'id,user_id,amount,saved_on,note,created_at'

export function localSavingsDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return year + '-' + month + '-' + day
}

export function validateSavingsDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const day = Number(date.slice(8, 10))
  const parsed = new Date(year, month - 1, day)
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() + 1 === month &&
    parsed.getDate() === day &&
    date <= localSavingsDate(new Date())
  )
}

/**
 * Savings are cumulative across months. Only the monthly-added subtotal
 * changes when a new month begins; old contributions remain in the balance.
 */
export function summarizeSavingsContributions(
  items: SavingsContribution[],
  month: string,
): { totalSaved: number; savedThisMonth: number } {
  return items.reduce(
    (summary, item) => {
      summary.totalSaved += item.amount
      if (item.saved_on.startsWith(month)) summary.savedThisMonth += item.amount
      return summary
    },
    { totalSaved: 0, savedThisMonth: 0 },
  )
}

export async function listSavingsContributions(
  userId: string,
): Promise<SavingsContribution[]> {
  if (!userId) throw new Error('Sign in to view your savings.')

  // Supabase queries may have a server-side row cap. Page through the
  // contributions so long-running savings histories do not lose old months.
  const pageSize = 500
  let offset = 0
  const all: SavingsContribution[] = []

  while (true) {
    const { data, error } = await supabase
      .from('savings_contributions')
      .select(SELECT_COLUMNS)
      .eq('user_id', userId)
      .order('saved_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1)

    if (error) throw new Error('Unable to load savings: ' + error.message)

    const batch = ((data ?? []) as SavingsContribution[]).map((item) => ({
      ...item,
      amount: Number(item.amount),
    }))
    all.push(...batch)
    if (batch.length < pageSize) break
    offset += pageSize
  }

  return all
}

export async function addSavingsContribution(
  userId: string,
  amountText: string,
  savedOn: string,
  note: string,
): Promise<SavingsContribution> {
  if (!userId) throw new Error('Sign in to add savings.')
  const cleaned = amountText.trim()
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(cleaned)) {
    throw new Error('Enter a valid amount with up to 2 decimal places.')
  }
  const amount = Number(cleaned)
  if (!(amount > 0 && amount <= 9999999.99)) {
    throw new Error('Savings amount must be greater than zero.')
  }
  if (!validateSavingsDate(savedOn)) {
    throw new Error('Enter a valid date (YYYY-MM-DD) that is not in the future.')
  }
  if (note.length > 500) {
    throw new Error('Your note must be 500 characters or fewer.')
  }

  const { data, error } = await supabase
    .from('savings_contributions')
    .insert({
      user_id: userId,
      amount,
      saved_on: savedOn,
      note: note.trim() || null,
    })
    .select(SELECT_COLUMNS)
    .single()

  if (error) throw new Error('Unable to save contribution: ' + error.message)
  if (!data) throw new Error('No savings record was returned.')
  return { ...(data as SavingsContribution), amount: Number(data.amount) }
}

export async function deleteSavingsContribution(userId: string, id: string) {
  if (!userId || !id) throw new Error('A valid savings entry is required.')

  const { data, error } = await supabase
    .from('savings_contributions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')

  if (error) throw new Error('Unable to delete contribution: ' + error.message)
  if (!data?.length) throw new Error('Savings entry was not found or already deleted.')
}
