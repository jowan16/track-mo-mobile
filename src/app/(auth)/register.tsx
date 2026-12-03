import { router } from 'expo-router'
import { useState } from 'react'
import { useAutoDismiss } from '@/hooks/useAutoDismiss'

import {
  AuthBrand,
  AuthButton,
  AuthCard,
  AuthCheckbox,
  AuthDivider,
  AuthFooter,
  AuthHeading,
  AuthInlineLink,
  AuthNotice,
  AuthScreen,
  AuthStatusIcon,
  AuthTextField,
} from '@/components/auth/auth-ui'
import { supabase } from '@/services/supabase'
import { getPasswordConfirmationError } from '@/utils/registrationValidation'
import { SignupVerificationCode } from '@/components/auth/SignupVerificationCode'

const EMAIL_PATTERN = /^[A-Z0-9.!#$%&'*+/=?^`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i
const LIKELY_MISTYPED_EMAIL_DOMAINS = new Set([
  'gmail.comi', 'gmail.comm', 'gmail.con', 'gmai.com', 'gmial.com',
  'yahoo.con', 'yaho.com', 'hotmail.con', 'outlook.con', 'outlok.com',
])

function getRegistrationPasswordError(password: string): string | null {
  if (password.length < 12) return 'Password must contain at least 12 characters.'
  if (!/[A-Z]/.test(password)) return 'Add at least one uppercase letter.'
  if (!/[a-z]/.test(password)) return 'Add at least one lowercase letter.'
  if (!/\\d/.test(password)) return 'Add at least one number.'
  if (!/[^A-Za-z0-9]/.test(password)) return 'Add at least one symbol.'
  return null
}

function getEmailValidationError(value: string): string | null {
  const normalized = value.trim()
  if (!normalized || normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
    return 'Enter a valid email address.'
  }

  const domain = normalized.slice(normalized.lastIndexOf('@') + 1).toLowerCase()
  if (LIKELY_MISTYPED_EMAIL_DOMAINS.has(domain)) {
    return 'Check the email domain; it may be misspelled.'
  }

  return null
}
const AUTH_REDIRECT_URL = 'trackmomobile://verify-email'

export default function RegisterScreen() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [loading, setLoading] = useState(false)
  const [banner, setBanner] = useState('')
  const [successEmail, setSuccessEmail] = useState('')
  const [resending, setResending] = useState(false)
  const [resendSerial, setResendSerial] = useState(0)
  const [resendFeedback, setResendFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  useAutoDismiss(banner, () => setBanner(''))
  useAutoDismiss(resendFeedback, () => setResendFeedback(null))

  const handleRegister = async () => {
    if (loading) return

    const nextErrors: Record<string, string> = {}
    const normalizedName = fullName.trim()
    const normalizedEmail = email.trim()

    if (!normalizedName) nextErrors.fullName = 'Enter your name.'
    else if (normalizedName.length > 60) nextErrors.fullName = 'Name is too long (60 characters max).'

    const emailError = getEmailValidationError(normalizedEmail)
    if (emailError) nextErrors.email = emailError

    const passwordMessage = getRegistrationPasswordError(password)
    if (passwordMessage) {
      nextErrors.password = passwordMessage
    }

    // Reject mismatched passwords before calling Supabase signUp.
    // Previously the mismatch appeared visually but registration continued.
    const confirmationError = getPasswordConfirmationError(password, confirmPassword)
    if (confirmationError) nextErrors.confirmPassword = confirmationError

    if (!acceptedTerms) {
      nextErrors.terms = 'You must accept the terms to continue.'
    }

    setErrors(nextErrors)
    setBanner('')

    if (Object.keys(nextErrors).length > 0) return

    try {
      setLoading(true)

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: { full_name: normalizedName },
          emailRedirectTo: AUTH_REDIRECT_URL,
        },
      })

      if (error) {
        if (/registered|exists/i.test(error.message)) {
          setErrors({ email: 'This email is already registered. Log in instead.' })
          return
        }
        const code = 'code' in error ? String(error.code ?? '') : ''
        const message = `${code} ${error.message}`.toLowerCase()
        setBanner(
          /rate.?limit|too many requests|429/.test(message)
            ? 'Too many registration attempts. Please wait a moment and try again.'
            : /password.*(weak|short)|weak_password/.test(message)
              ? 'Your password does not meet the security requirements. Please choose a stronger password.'
              : /network|fetch|timeout|connection/.test(message)
                ? 'Unable to connect. Check your internet connection and try again.'
                : 'Unable to create your account. Please review your details and try again.',
        )
        return
      }

      if (data.user && data.user.identities?.length === 0) {
        setErrors({ email: 'This email is already registered. Log in instead.' })
        return
      }

      // Registration must always return the user to the login screen.
      // Supabase may create a session immediately when email confirmation is disabled.
      if (data.session) {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) throw signOutError
      }

      setSuccessEmail(normalizedEmail)
    } catch {
      setBanner('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleResendVerification = async () => {
    if (resending || !successEmail) return

    setResending(true)
    setResendFeedback(null)

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: successEmail,
        options: {
          emailRedirectTo: AUTH_REDIRECT_URL,
        },
      })

      if (error) throw error

      setResendSerial((value) => value + 1)
      setResendFeedback({
        type: 'success',
        message: 'A new verification email has been requested. Use the latest code.',
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to resend the verification email. Please try again.'
      const errorCode =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code ?? '')
          : ''
      setResendFeedback({
        type: 'error',
        message: /already confirmed|already verified|email_confirmed|user_already_exists/i.test(`${errorCode} ${message}`)
          ? 'This email address has already been verified. You can log in to your account.'
          : /email address not authorized|email_address_not_authorized/i.test(`${errorCode} ${message}`)
            ? 'Supabase default email service only sends to authorized project team addresses. Configure custom SMTP (for example, Brevo) to send verification emails to other addresses.'
            : /rate limit|too many requests|over_email_send_rate_limit|429/i.test(`${errorCode} ${message}`)
              ? 'A verification email was requested recently. Please wait at least 60 seconds before trying again.'
              : /smtp|email provider|mail send|failed to send/i.test(message)
                ? 'The email service could not send the verification message. Check the configured SMTP provider and its delivery logs.'
                : 'Unable to resend the verification email. Please try again later.',
      })
    } finally {
      setResending(false)
    }
  }

  if (successEmail) {
    return (
      <AuthScreen>
        <AuthBrand />

        <AuthCard>
          <AuthStatusIcon tone="success" />
          <AuthHeading
            eyebrow="ACCOUNT CREATED"
            title="Verify your email"
            description="Enter the verification code from your latest email to activate your account."
          />

          <SignupVerificationCode
            initialEmail={successEmail}
            key={resendSerial}
            onVerified={() => router.replace('/(auth)/verify-email?status=success' as never)}
          />

          {resendFeedback ? (
            <AuthNotice tone={resendFeedback.type}>{resendFeedback.message}</AuthNotice>
          ) : null}

          <AuthButton
            tone="secondary"
            title="Resend Verification Email"
            loadingTitle="Sending…"
            loading={resending}
            onPress={handleResendVerification}
          />
          <AuthButton
            title="Back to Login"
            topGap={12}
            onPress={() => router.replace('/(auth)/login')}
          />
        </AuthCard>

        <AuthFooter />
      </AuthScreen>
    )
  }

  return (
    // Dense layout so the whole form fits on one phone screen.
    <AuthScreen dense>
      <AuthBrand tagline="Start tracking today" />

      <AuthCard>
        <AuthHeading
          title="Create account"
          collapsibleDescription
          description="Create a free account to record expenses, set budgets and see simple reports."
        />

        {banner ? <AuthNotice tone="error">{banner}</AuthNotice> : null}

        <AuthTextField
          label="Full Name"
          icon="person"
          value={fullName}
          onChangeText={(value) => {
            setFullName(value)
            if (errors.fullName) {
              const normalized = value.trim()
              setErrors((previous) => ({ ...previous, fullName: !normalized ? 'Enter your name.' : normalized.length > 60 ? 'Name is too long (60 characters max).' : '' }))
            }
          }}
          placeholder="Enter your full name"
          autoComplete="name"
          autoCapitalize="words"
          editable={!loading}
          maxLength={60}
          onBlur={() => {
            const normalized = fullName.trim()
            setErrors((previous) => ({ ...previous, fullName: !normalized ? 'Enter your name.' : normalized.length > 60 ? 'Name is too long (60 characters max).' : '' }))
          }}
          error={errors.fullName}
        />

        <AuthTextField
          label="Email"
          icon="mail"
          value={email}
          onChangeText={(value) => {
            setEmail(value)
            if (errors.email) setErrors((previous) => ({ ...previous, email: getEmailValidationError(value) ?? '' }))
          }}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!loading}
          onBlur={() => setErrors((previous) => ({ ...previous, email: getEmailValidationError(email) ?? '' }))}
          error={errors.email}
        />

        <AuthTextField
          label="Password"
          icon="lock"
          secure
          value={password}
          onChangeText={(value) => {
            setPassword(value)
            if (errors.password || errors.confirmPassword) {
              const passwordError = getRegistrationPasswordError(value) ?? ''
              const confirmationError = errors.confirmPassword ? getPasswordConfirmationError(value, confirmPassword) ?? '' : confirmPassword ? getPasswordConfirmationError(value, confirmPassword) ?? '' : ''
              setErrors((previous) => ({ ...previous, password: passwordError, confirmPassword: confirmationError }))
            }
          }}
          placeholder="Create a password"
          // Prevent Android/iOS password autofill from inserting different
          // generated values into the two confirmation fields.
          autoComplete="off"
          importantForAutofill="no"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!loading}
          onBlur={() => {
            const passwordError = getRegistrationPasswordError(password) ?? ''
            const confirmationError = confirmPassword ? getPasswordConfirmationError(password, confirmPassword) ?? '' : ''
            setErrors((previous) => ({ ...previous, password: passwordError, ...(confirmPassword ? { confirmPassword: confirmationError } : {}) }))
          }}
          error={errors.password}
        />

        <AuthTextField
          label="Confirm Password"
          icon="lock"
          secure
          value={confirmPassword}
          onChangeText={(value) => {
            setConfirmPassword(value)
            if (errors.confirmPassword || errors.password) {
              const confirmationError = value ? getPasswordConfirmationError(password, value) ?? '' : errors.confirmPassword ? getPasswordConfirmationError(password, value) ?? '' : ''
              setErrors((previous) => ({
                ...previous,
                confirmPassword: confirmationError,
                ...(previous.password === 'Passwords do not match.' ? { password: confirmationError } : {}),
              }))
            }
          }}
          placeholder="Re-enter your password"
          autoComplete="off"
          importantForAutofill="no"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!loading}
          onBlur={() => {
            const confirmationError = getPasswordConfirmationError(password, confirmPassword)
            setErrors((previous) => ({
              ...previous,
              confirmPassword: confirmationError ?? '',
            }))
          }}
          error={errors.confirmPassword}
        />

        <AuthCheckbox
          checked={acceptedTerms}
          onToggle={() => {
            setAcceptedTerms((previous) => {
              const nextValue = !previous
              if (nextValue) setErrors((current) => ({ ...current, terms: '' }))
              return nextValue
            })
          }}
          disabled={loading}
          error={errors.terms}
        >
          I agree to the{' '}
          <AuthInlineLink onPress={() => router.push('/(auth)/terms')}>Terms and Conditions</AuthInlineLink>
          {' '}and{' '}
          <AuthInlineLink onPress={() => router.push('/(auth)/privacy-policy')}>{'Privacy\u00A0Policy'}</AuthInlineLink>
          .
        </AuthCheckbox>

        <AuthButton
          title="Sign up"
          loadingTitle="Creating account…"
          loading={loading}
          onPress={handleRegister}
          topGap={4}
        />

        <AuthDivider label="Already have an account?" />

        <AuthButton
          tone="secondary"
          title="Log in"
          onPress={() => router.replace('/(auth)/login')}
          disabled={loading}
        />
      </AuthCard>

      <AuthFooter collapsible />
    </AuthScreen>
  )
}
