# Confirm signup: email-link flow (mobile)

## Purpose
Track Mo, Pake Ko! uses **email confirmation links**, not verification-code
entry. Registration calls `supabase.auth.signUp`, while resending calls
`supabase.auth.resend({ type: 'signup', email, ... })`.
The app keeps the registration email in memory for resending; the signup
confirmation screen has no email or code input.

## Hosted Supabase configuration (manual dashboard check)
1. In Supabase Dashboard > Authentication > Providers > Email, keep
   **Confirm email** enabled.
2. In Authentication > Email Templates > **Confirm signup**, the email must
   contain a working confirmation link:
   ```html
   <p>Confirm your Track Mo, Pake Ko! account:</p>
   <p><a href="{{ .ConfirmationURL }}">Confirm Email</a></p>
   <p>If you didn't create this account, you can ignore this email.</p>
   ```
   Keep your existing branding if desired. Do not replace the confirmation
   URL with `{{ .Token }}` alone; that would require a code-entry UI.
3. In Authentication > URL Configuration, allow
   `trackmomobile://verify-email` for installed mobile builds.
   The configured `trackmomobile` scheme is in `app.json`.
4. Keep the app's publishable key and SMTP credentials configured normally.
   Never put a service role key in the mobile app.

**These hosted settings are NOT changed by a Git commit.** The Supabase
connector available here cannot read or edit the hosted Auth email templates
or redirect allowlist. Verify these settings in the Dashboard before
conducting a live email delivery test.

## iPhone Expo Go limitation
The custom `trackmomobile://` callback **cannot be opened by Expo Go**.
For complete email-link -> app confirmation, install an iOS/Android
development build or production build with the URL scheme registered.
Expo Go is suitable for the form and delivery tests, but not for testing
native callback reopening. A browser error on the redirect can happen even
if Supabase already confirmed the email: return to the app and try Login
before requesting another link.

A stable browser-only fallback requires a separately hosted HTTPS
confirmation-success page and a matching Supabase redirect configuration.
Do not invent or use a placeholder production URL.

## Verification checklist
- Register a new test account once and confirm it is awaiting verification.
- Check that the latest confirmation email has a **Confirm Email** link.
- Open the link from a device with the app installed as a development build.
- Verify it shows success and that login works with the account.
- Verify requesting a new link does not create another user.
- Verify an expired/used link shows a clear error and users can resend.
- Check Supabase Auth logs for email delivery, redirect and token errors.
- Confirm RLS and private profile grants remain unchanged.

Local `supabase/config.toml` is for development and does **not** automatically
change the hosted Supabase Auth configuration. This switch requires no SQL
migration, no profile changes and no edge function deployment.
