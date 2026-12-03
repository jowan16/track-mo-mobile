# Email confirmation setup (Expo Go, Android and iOS)

## Why the browser error occurs

Registration sends a Supabase confirmation email with `emailRedirectTo:
trackmomobile://verify-email`. Only an installed development/production app
registering the `trackmomobile` scheme can receive that callback. Expo Go
does not register the app's custom scheme, so iOS may show "The application
couldn't be opened" after the email link verifies at Supabase.

Email delivery is not the failing step. Some users may already be confirmed
when the redirect errors; ask them to try logging in before resending.

## Stable fallback: code verification (6- or 8-digit)

The mobile app provides a **verification code** field after registration
and a **Verify email** link on the login screen. It uses the email address
already provided at registration or Login, so users do not have to type the
address again on the verification screen. It calls Supabase
`auth.verifyOtp({ email, token, type: 'email' })` then signs out the
temporary session, returning users to Login.

The app accepts both six- and eight-digit OTPs for compatibility. It
**cannot shorten an eight-digit OTP** that the hosted Supabase Auth server
generated. The input preserves leading zeros and sends the full code.

To make **new emails use six digits only**, open the hosted project's
Supabase Dashboard > Authentication > Sign In / Providers > Email and set
**Email OTP length** to **6** (then save). This is a hosted Auth project
setting, distinct from `supabase/config.toml` used for local development.
After changing it, request one *new* confirmation email and use the latest
code; old emailed codes may have a different length.

**Required dashboard configuration:** the hosted Supabase project's
"Confirm signup" email template must display `{{ .Token }}`.

1. Open Supabase Dashboard > Authentication > Email Templates > Confirm signup.
2. Add the following within the existing email HTML, retaining any desired
   confirmation link and branding:

   ```html
   <p>Use this six-digit code in Track Mo, Pake Ko! to verify your email:</p>
   <p style="font-size:28px;font-weight:700;letter-spacing:4px">{{ .Token }}</p>
   <p>If you didn't create an account, ignore this email. Never share this code.</p>
   ```

3. Save the template. Do not paste actual user codes or access tokens into
   chat, logs, tests or documentation.
4. For a test account still unverified, request ONE new verification email
   using the app. Enter the code from the **latest** email.
5. Confirm that the app displays verification success and allows login.
6. Also test the original email link on a device with an installed iOS/Android
   development or production build registering `trackmomobile`.

Use Supabase Auth URL Configuration to permit
`trackmomobile://verify-email` and `trackmomobile://reset-password`
for installed builds. These callback URLs are not supported by Expo Go.

## Notes

- The hosted email template is not changed by a Git commit: the dashboard
  change in step 2 must be applied separately.
- Do not disable email confirmation to work around the browser error.
- SMTP link tracking may wrap the Supabase URL (such as a Brevo tracking
  domain), but that alone does not prove a delivery or verification failure.
- Password reset is still link-based and needs a development/production build
  for the `trackmomobile://reset-password` callback; the six-digit fallback
  added here covers **sign-up confirmation only**.
- If the user receives a redirect error, first try Login. A Supabase
  confirmation can succeed even when opening the mobile app fails afterward.
