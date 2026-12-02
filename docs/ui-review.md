# UI/UX review: Track-Mo-Mobile

Reviewed from the code of every screen (not from rendered screenshots). Findings are measured, not guessed.

## Findings and what was done

| # | Problem found | Where | Action |
|---|---|---|---|
| 1 | Admin uses an indigo + cool-slate palette; the rest of the app is teal/mint. Admin (and its PDF report) looks like a different product. | All Admin screens, `AdminShell`, admin PDF export | **Fixed**: remapped to the Track-Mo teal palette and the same neutrals as the User section |
| 2 | Tiny text (9-11px): Admin Users has 30 of 46 font sizes under 12px, Expenses 33 of 75, Budgets 25 of 51. | Admin + User screens | **Fixed**: same type scale already applied to the Dashboard, plus line-height guard |
| 3 | Touch targets of 31-42px (Admin pagination 31px, action buttons 34px, close buttons 36px). | 9 files | **Fixed**: raised to 44px |
| 4 | Content stretches edge to edge on tablet/web (only the Dashboard and one Learn page had a max width). | 11 pages | **Fixed**: centred, max 760px (Admin 960px) |
| 5 | Many Pressables announce nothing to screen readers. | 18 files, 70 controls | **Fixed**: `accessibilityRole="button"` added where missing |
| 6 | TypeScript error in `AdminShell` (`segments[1]`). | `AdminShell.tsx` | **Fixed** (type cast only) |

## Not changed (needs a decision, more testing, or approval)

- **Admin has no dark mode**, while the User section does. Making it theme-aware is a larger change.
- **Duplicated palettes:** `index`, `expenses`, `budgets`, `scan-receipt` each define their own `LIGHT_COLORS` / `getCOLORS`. A shared theme module would remove ~5 copies. Refactor with regression risk.
- **Text-glyph icons** (`⌂ ▦ ♙ ▥ ☰ ×`) render differently across devices. A vector icon set would be consistent, but adds a dependency, so it needs your approval.
- **Login** keeps its own styles (kept untouched on request); it could be refactored onto the shared auth kit.
- Two remaining `tsc` errors are Expo template leftovers (`animated-icon.module.css`, `@/global.css`), not from the app screens.
- Per-screen UX details (empty/loading states on Reports and Learn, confirmation wording, form layouts in Expenses/Budgets modals) need to be judged on screenshots.

## Verification

Run on a clean copy of this branch:

- `npx tsc --noEmit`: AdminShell error fixed; no new errors (2 template errors remain)
- `npx jest`: 8 suites, 129 tests pass
- `npx expo export --platform android`: bundles successfully
- Script is idempotent (second run changes nothing)

**Not verified:** how the screens look. No device or browser was available, so layouts, text fit and colours must be checked by eye.
