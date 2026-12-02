import { describe, expect, it } from '@jest/globals'
import { isSavingsExpenseCategory } from '@/utils/categoryHelpers'

describe('legacy Savings category separation', () => {
  it('recognizes old Savings categories by either their slug or display name', () => {
    expect(isSavingsExpenseCategory({ slug: 'savings', name: 'Savings' })).toBe(true)
    expect(isSavingsExpenseCategory({ slug: 'savings', name: 'Legacy transfer' })).toBe(true)
    expect(isSavingsExpenseCategory({ slug: 'legacy-12', name: ' SAVINGS ' })).toBe(true)
    expect(isSavingsExpenseCategory({ name: 'savings' })).toBe(true)
  })

  it('does not hide Others, ordinary spending categories or similarly named categories', () => {
    expect(isSavingsExpenseCategory({ slug: 'others', name: 'Others' })).toBe(false)
    expect(isSavingsExpenseCategory({ slug: 'shopping', name: 'Shopping' })).toBe(false)
    expect(isSavingsExpenseCategory({ slug: 'save-goals', name: 'Savings Goals' })).toBe(false)
    expect(isSavingsExpenseCategory({ name: 'Others & Savings' })).toBe(false)
    expect(isSavingsExpenseCategory({ slug: null, name: null })).toBe(false)
  })

  it('only filters visible expense category choices, leaving original data unchanged', () => {
    const categories = [
      { id: 1, slug: 'transportation', name: 'Transportation' },
      { id: 2, slug: 'savings', name: 'Savings' },
      { id: 3, slug: 'others', name: 'Others' },
    ]
    const visible = categories.filter((category) => !isSavingsExpenseCategory(category))
    expect(visible.map((category) => category.name)).toEqual(['Transportation', 'Others'])
    expect(categories).toHaveLength(3)
  })
})
