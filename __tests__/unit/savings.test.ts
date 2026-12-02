import { describe, expect, it, jest } from '@jest/globals'

jest.mock('@/services/supabase', () => ({
  supabase: { from: jest.fn() },
}))

import {
  addSavingsContribution,
  deleteSavingsContribution,
  localSavingsDate,
  summarizeSavingsContributions,
  validateSavingsDate,
  type SavingsContribution,
} from '@/services/savings'

const contribution = (id: string, amount: number, savedOn: string): SavingsContribution => ({
  id,
  user_id: 'test-user',
  amount,
  saved_on: savedOn,
  note: null,
  created_at: savedOn + 'T12:00:00Z',
})

describe('Savings rollover and validation', () => {
  it('formats local dates with two-digit months and days', () => {
    expect(localSavingsDate(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('keeps last month contributions in the balance while counting only this month additions', () => {
    const records = [
      contribution('nov', 500, '2026-11-30'),
      contribution('dec', 200, '2026-12-01'),
    ]
    expect(summarizeSavingsContributions(records, '2026-12')).toEqual({
      totalSaved: 700,
      savedThisMonth: 200,
    })
  })

  it('rolls the accumulated savings forward into a month with no deposits', () => {
    const records = [
      contribution('nov', 500, '2026-11-30'),
      contribution('dec', 200, '2026-12-01'),
    ]
    expect(summarizeSavingsContributions(records, '2027-01')).toEqual({
      totalSaved: 700,
      savedThisMonth: 0,
    })
  })

  it('recalculates the total after a backdated contribution', () => {
    const records = [
      contribution('nov', 500, '2026-11-30'),
      contribution('dec', 200, '2026-12-01'),
      contribution('backdated', 100, '2026-11-15'),
    ]
    expect(summarizeSavingsContributions(records, '2026-12')).toEqual({
      totalSaved: 800,
      savedThisMonth: 200,
    })
    expect(summarizeSavingsContributions(records, '2026-11').savedThisMonth).toBe(600)
  })

  it('returns zero totals for an empty savings history', () => {
    expect(summarizeSavingsContributions([], '2026-12')).toEqual({
      totalSaved: 0,
      savedThisMonth: 0,
    })
  })

  it('accepts today as a savings date', () => {
    expect(validateSavingsDate(localSavingsDate(new Date()))).toBe(true)
  })

  it('accepts historical leap days', () => {
    expect(validateSavingsDate('2024-02-29')).toBe(true)
  })

  it('rejects invalid dates and incorrect date formats', () => {
    expect(validateSavingsDate('2026-02-29')).toBe(false)
    expect(validateSavingsDate('2026-04-31')).toBe(false)
    expect(validateSavingsDate('2026-13-01')).toBe(false)
    expect(validateSavingsDate('02/12/2026')).toBe(false)
  })

  it('rejects future savings dates', () => {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    expect(validateSavingsDate(localSavingsDate(tomorrow))).toBe(false)
  })

  it('rejects an empty savings amount before writing to the database', async () => {
    await expect(addSavingsContribution('test-user', '', localSavingsDate(new Date()), ''))
      .rejects.toThrow('Enter a valid amount')
  })

  it('rejects zero, negative and over-precision savings amounts', async () => {
    const today = localSavingsDate(new Date())
    await expect(addSavingsContribution('test-user', '0', today, '')).rejects.toThrow('greater than zero')
    await expect(addSavingsContribution('test-user', '-10', today, '')).rejects.toThrow('valid amount')
    await expect(addSavingsContribution('test-user', '10.999', today, '')).rejects.toThrow('valid amount')
  })

  it('rejects savings amounts above the supported maximum', async () => {
    await expect(addSavingsContribution('test-user', '10000000', localSavingsDate(new Date()), ''))
      .rejects.toThrow('valid amount')
  })

  it('rejects dates in the future before inserting savings', async () => {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    await expect(addSavingsContribution('test-user', '200', localSavingsDate(tomorrow), ''))
      .rejects.toThrow('not in the future')
  })

  it('rejects notes longer than 500 characters', async () => {
    await expect(addSavingsContribution('test-user', '200', localSavingsDate(new Date()), 'x'.repeat(501)))
      .rejects.toThrow('500 characters')
  })

  it('requires a signed-in user for new contributions', async () => {
    await expect(addSavingsContribution('', '200', localSavingsDate(new Date()), ''))
      .rejects.toThrow('Sign in')
  })

  it('requires a valid identifier for deleting a contribution', async () => {
    await expect(deleteSavingsContribution('test-user', '')).rejects.toThrow('valid savings entry')
  })
})
