# System audit fix plan

Baseline is merged main at `7001062`. Keep implementation and verification together so each fix can be reviewed against the behavior it changes.

## 1. Paginate financial queries

- [x] Fetch every matching expense for Dashboard, Reports, and CSV/PDF exports using a shared paging helper and a unique final sort key.
- [x] Keep each consumer's date and archive filters. Surface any page error and test a result with 1,001 expenses and a failure on a later page.

## 2. Align report and export scope

- [x] Include historical expenses for categories the account stopped tracking. Keep the existing archive option and tracked-category scope for budget calculations.
- [x] Verify a historical untracked category appears in both Reports and exported totals.

## 3. Support browser report exports

- [x] Download CSV in the browser and provide a printable PDF report with the same HTML and figures as native export. Keep native file generation and sharing.
- [x] Verify browser download, report printing, and Android, iOS, and web exports.

## 4. Harden repository Supabase code

- [x] Reconcile the checked-in migrations and PR #17, and add verification for restrictive account-status policies, ownership, and internal grants.
- [x] Escape category-derived text in budget email and cover it with a regression check.
- [x] Reconcile PR #19 with current main. Validate JPEG and PNG file signatures before forwarding receipt bytes, and enforce an atomic per-account OCR quota.
- [x] Verify ownership and quota denial with two accounts in an isolated PostgreSQL fixture. Verify signature mismatch and escaped email output separately with Deno tests.

## 5. Extend CI and clear lint

- [x] Run the unit suite and TypeScript on pull requests and main alongside the dependency audit.
- [x] Resolve existing lint errors while preserving behavior, then include lint in CI. Verify the workflow's commands from a clean checkout.

## Verification

- Jest passed 150 tests. TypeScript and Expo lint passed with zero warnings or errors.
- Expo exported Android, iOS, and web using placeholder Supabase settings. npm audit returned zero high or critical findings and 21 moderate findings.
- Chromium against a mocked API verified the yearly report and downloaded CSV include all 1,001 expenses, including a historical untracked category. The PDF preview showed the same total, invoked browser printing, and displayed feedback when the popup was blocked.
- An isolated PostgreSQL fixture applied both migrations and passed the RLS policy check. Two accounts had isolated expenses and categories. One account exhausted its 20-request allowance while the other retained its own allowance. Suspended accounts were denied access.
- Deno checked both Edge Function entrypoints and passed three tests for image signatures and budget email escaping.

## Deployment boundary

Live Supabase was skipped as requested. The isolated fixture exercises PostgreSQL policies and the quota, and Deno covers the Edge Function code. Confirm the actual deployed policy catalog and run the same checks against the full staging stack before rollout. After staging, apply the quota migration before deploying the OCR function.
