# Manual test plan — category removal and budget archival

Use a non-admin test account with at least one selected category, one active budget for that category, and existing expenses in that category. Do not use a real account unless you are comfortable changing its selections and budgets.

| No. | Test steps | Expected result |
|---|---|---|
| 1 | Open Dashboard → Manage Categories. Deselect a category that has an active budget, then save and confirm the removal prompt. | Category is removed from tracked categories. Its active budget record(s), including allocations from other months, appear in Archive → Budgets. |
| 2 | Open Budgets for the current month. | The removed category's archived budget is excluded from monthly allowance, budget used, remaining budget, and category budget cards. |
| 3 | Open Expenses and Reports. Review expenses previously recorded under the removed category. | Expense records and historical report totals remain unchanged. No expense is archived or deleted by category removal. |
| 4 | Return to Dashboard → Manage Categories and re-add the same category. | Category appears as tracked again. Its previously archived budgets remain archived and do not appear in Dashboard or Budgets. |
| 5 | Open Budgets and add a new allocation for the re-added category. | Category is available for a fresh budget. The new allocation requires a new amount and becomes the only active allocation for that category/month. |
| 6 | Open Archive → Budgets and explicitly restore an older budget for the same category/month while the new allocation is active. | Restore is rejected with a clear duplicate-active-budget explanation; neither budget is silently overwritten. |
| 7 | Archive or remove the new active allocation, then explicitly restore the older archived budget. | Restore succeeds when no conflicting active budget exists. |
| 8 | Repeat category removal when the category has no active budgets. | Category selection is removed successfully; expense history remains untouched. |

## Database verification

After applying the migration to the intended Supabase project, run:

`supabase/tests/category_removal_budget_archival.sql`

Every returned `passed` value should be `true`.

The RPC is a single PostgreSQL transaction. If archiving budgets or removing the category selection fails, the entire category-selection operation rolls back.
