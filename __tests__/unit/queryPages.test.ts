import { describe, expect, it, jest } from '@jest/globals'
import { queryPages } from '@/services/queryPages'

describe('queryPages', () => {
  it('returns all 1,001 rows across the API page boundaries', async () => {
    const rows = Array.from({ length: 1001 }, (_, id) => ({ id }))
    const fetchPage = jest.fn(async (from: number, to: number) => ({
      data: rows.slice(from, to + 1),
      error: null,
    }))

    await expect(queryPages(fetchPage)).resolves.toEqual({ data: rows, error: null })
    expect(fetchPage.mock.calls).toEqual([[0, 499], [500, 999], [1000, 1499]])
  })

  it('returns a later page failure without exposing partial totals', async () => {
    const error = { code: 'PGRST303', message: 'JWT expired' }
    const fetchPage = async (from: number) => from === 0
      ? { data: Array.from({ length: 500 }, (_, id) => ({ id })), error: null }
      : { data: null, error }

    await expect(queryPages(fetchPage)).resolves.toEqual({ data: null, error })
  })
})
