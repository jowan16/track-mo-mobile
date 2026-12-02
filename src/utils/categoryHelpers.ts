/**
 * Savings has a dedicated ledger and is not a spending/budget category.
 * Preserve legacy category rows and historical expenses in the database;
 * only hide Savings from new expense/category management choices.
 */
export function isSavingsExpenseCategory(category: { slug?: string | null; name?: string | null }): boolean {
  return category.slug?.trim().toLowerCase() === 'savings' ||
    category.name?.trim().toLowerCase() === 'savings'
}
