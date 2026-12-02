# Unified icons implementation plan

Use the installed Expo Symbols package on SDK 58. Define semantic names with SF Symbol mappings on iOS and Material Symbol mappings on Android and web.

1. Add a typed shared icon component with consistent sizes, tint, and decorative accessibility behavior. Route category rendering through it while preserving the picker catalog, saved keys, legacy aliases, and custom images.
2. Migrate all four Financial Literacy screens. Use shared symbols for topic cards, activities, navigation, results, and feedback. Preserve lesson links and game behavior.
3. Migrate user and admin navigation, dashboard, Expenses, Budgets, Archive, Reports, receipt scanning, Auth, Settings, and the remaining shared UI. Use the same name for the same action and label icon-only controls with their action. Keep brand assets and meaningful text.
4. Verify the Material symbol mappings, scan for remaining UI glyphs, compare lint with the baseline, run TypeScript and the existing tests, and smoke-test rendering on iOS, Android, and web where available. Check light and dark themes, icon-only controls, and existing categories.

Keep the changes in a focused Git diff with the starting revision at `568bbf4`. The rollout is UI-only and requires no dependency, data, or configuration migration. If committed separately, roll back with `git revert <icon-change-commit>`. While uncommitted, review `git diff` and discard only icon migration hunks with `git restore -p -- <affected-files>`, then remove the new icon module, its test, and this plan if needed. Preserve any unrelated edits. Re-run typecheck and tests after rollback.

## Verification record

- The Material catalog contains every configured app and category symbol name. TypeScript checks the SF Symbol names against the installed type declarations.
- Automated tests cover platform mapping and decorative markup, legacy category aliases, custom category images, and unknown category keys.
- The web login smoke test rendered mail and lock icons in Firefox at a mobile viewport and verified the password visibility toggle. Authenticated screens and native device rendering require device or account access for visual and assistive-technology checks.
- The tracked Git diff passes a reverse-apply dry run. The rollback steps above cover the new files.
