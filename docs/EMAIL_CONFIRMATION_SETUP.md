# Confirm signup — in-app verification code

Track Mo, Pake Ko! now verifies new accounts with an email code entered
directly in the app. The email is captured at registration or Login;
the verification form displays **only the code field**, not the email input.

## Supabase hosted Confirm signup template — REQUIRED MANUAL UPDATE

The hosted Dashboard's email template is not tracked in GitHub and was
previously changed to a confirmation link. You must update the **Confirm signup**
email template again for OTP entry to work.

Navigate to Supabase Dashboard > Authentication > Email Templates >
**Confirm signup**, and ensure the HTML contains:

\`\`\`html
<p>Verify your Track Mo, Pake Ko! account:</p>
<p>Your verification code is: <strong>{{ .Token }}</strong></p>
<p>If you did not register, ignore this email.</p>
\`\`\`

Leave the Email provider's **Confirm email** requirement enabled.
The app verifies via
\`supabase.auth.verifyOtp({ email, token, type: 'email' })\`.
The app accepts six- or eight-digit codes to support different hosted
Supabase configurations; **the server decides the code length**.
Never truncate an eight-digit code to six digits.
Request a new email after any template/configuration change.

## Registration validation and password login

The registration form now rejects mismatched passwords before calling Auth.
This prevents new accounts from being created with an unintended password.

Email verification does not set or change the account password.
If an already confirmed user gets \`invalid_credentials\`, they should use
**Forgot password** to recover access (requires a properly configured
recovery email template and an installed build for the existing app link).
Do **not** silently change existing users' passwords or reset their accounts.

## Testing
1. Sign up with mismatched Password and Confirm Password: registration must
   stop before the server call.
2. Sign up with matching fields and confirm using the latest email code.
3. Return to Login and sign in with the same email and password.
4. Test resend, an expired code, and multiple taps on Verify Email.
5. Review Auth logs for \`invalid_credentials\`, \`otp_expired\`, and SMTP errors.
6. Check that profiles RLS and backend migrations remain unchanged.

This flow works in Expo Go because code entry does not require
a \`trackmomobile://\` callback to open the app. Existing native deep-link
support for password reset remains unchanged.
