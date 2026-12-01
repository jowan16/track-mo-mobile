# Manual test plan: category removal and budget reset

Run these checks with a dedicated test account and test categories. Do not use a real account/category that contains records you need to preserve.

## Preconditions
- Sign in to a test user.
- Select at least two categories.
- Create active budgets for the category to be removed in the current month and a prior month.
- Add at least one expense to that category.
- Record the active budget count, archived budget count, and expense count before testing.

## Test cases

| No. | Test classification | Test steps | Test confirmation | Test results |
|---|---|---|---|---|
| 1 | Category removal | Open Dashboard category picker, deselect a category with active budgets, and save. Confirm the removal prompt. | The category is removed from tracked categories. All its active budgets, including prior-month budgets, appear in Archive. | Not Yet Tested |
| 2 | Expense history preservation | Open Expenses and Reports after removing the category. | Existing expenses remain stored and visible in the appropriate historical expense/report views; no expense is deleted or archived by category removal. | Not Yet Tested |
| 3 | Budget calculations | Open Dashboard and Budgets after removal. | Archived budgets no longer contribute to active budget totals, remaining budget, or category budget calculations. | Not Yet Tested |
| 4 | Re-add category | Re-open the category picker and select the same category again. | The category returns to tracked categories, but its previous budgets remain archived and do not reappear in active budgets. | Not Yet Tested |
| 5 | Fresh budget allocation | Open Budgets and create a new monthly budget for the re-added category. | A new active budget is created with the newly entered amount. Historical archived budgets remain unchanged. | Not Yet Tested |
| 6 | Explicit restore | In Archive, explicitly restore an old budget when no active budget exists for the same category/month/year. | Only the selected archived budget is restored. Other archived budgets remain archived. | Not Yet Tested |
| 7 | Restore conflict | Create a new active budget for a category/month, then attempt to restore its older archived budget for the same month. | The app displays a clear duplicate-budget message and does not overwrite the active budget. | Not Yet Tested |
| 8 | Atomic failure | In a non-production test environment, force the category-selection RPC to fail. | Neither the category selection nor its active budgets are partially changed. | Not Yet Tested |
| 9 | Ownership/security | Attempt the RPC while signed out, then as an authenticated user with only their own account. | Signed-out calls are rejected; an authenticated user can only change their own selections and budgets. | Not Yet Tested |
| 10 | Edit historical expense | Remove a category, then edit an existing expense that still uses that category without changing its category. | The expense can be saved; it remains associated with its original category and is not deleted or reassigned. | Not Yet Tested |

## Expected behavior
- Deselecting a category archives all its active budgets across every month and year.
- Expense rows are not updated, deleted, or archived by this operation.
- Re-adding a category does not restore any archived budget.
- Budget restoration remains an explicit user action in Archive.
