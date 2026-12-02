# Track-Mo security hardening — Phase 1

The application and migration changes in this document require a separate hosted Supabase rollout.

## Changes in this phase

1. Password policy is aligned in registration, password reset, and local Supabase configuration: at least 12 characters, uppercase and lowercase letters, a digit, and a symbol.
2. Receipt OCR already validates JPEG/PNG file signatures through PR #36.
3. A database migration adds a composite ownership constraint so a receipt cannot be linked to an expense belonging to another user. It checks existing rows before changing the constraint and preserves user_id when an expense is deleted.

## Hosted Supabase Auth settings still require a project-owner action

The supabase/config.toml file controls local Supabase CLI development. Committing it does not update the hosted project's Auth settings.

In the hosted Supabase Dashboard, open Authentication → Sign In / Providers → Email and configure:

- Minimum password length: 12
- Password requirements: lowercase, uppercase, digits, and symbols
- The current Supabase organization is on the Free plan, so leaked-password protection is not available unless the project is upgraded to Pro or above. Keep the 12-character and mixed-character requirements enabled as the available mitigation.
- Confirm email verification is enabled. The app also checks email_confirmed_at, but the server-side setting should enforce it too.

Official reference: https://supabase.com/docs/guides/auth/password-security

## Login throttling

The app's five-attempt lockout is stored on the device and is only a user-experience deterrent; clearing app data or using another device bypasses it. Supabase Auth has server-side IP-based sign-in/sign-up rate limiting. The repository's local Supabase config currently specifies 30 sign-in/sign-up requests per five minutes. Verify the hosted Auth rate-limit setting in the dashboard before launch; do not rely on the client lockout as the security boundary.

## SECURITY DEFINER function warnings

The current 13 warnings were reviewed against their live definitions. The admin RPC functions check the caller's active admin role internally and use an empty search_path. The session functions validate the caller/session identity. The is_active_user, is_admin, and is_current_user_admin helpers are used by RLS policies. Removing their EXECUTE grants blindly can break protected application queries; removing admin RPC grants would break existing admin screens. Keep these grants until the functions are redesigned and regression-tested. The warnings should be tracked as reviewed exceptions, not treated as proof of a vulnerability.

## Manual verification checklist

- Register with a compliant password; registration should proceed to email verification.
- Attempt registration and password reset with a password shorter than 12 characters or missing any required character class; the UI should reject it.
- Confirm a password reset using a compliant password still works.
- Upload a valid JPEG and PNG receipt; OCR should proceed.
- Rename a text/non-image file to .jpg, or upload a file whose MIME type claims JPEG but whose bytes are not JPEG; OCR should reject it with HTTP 415.
- Link a receipt to an expense owned by the same user; it should succeed.
- Attempt to link a receipt to another user's expense; the database should reject it.
- Delete an expense linked to a receipt; the receipt should remain and its expense_id should become null.

Do not apply the migration to production until the migration has been tested against a Supabase development database or disposable backup.

## Administrator MFA rollout

Ship the app with the administrator enrollment and challenge screen first. Verify an administrator can enroll, sign in again, and reach the admin screens before applying the AAL2 migration.
