import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Button, Card, Field, Icon, Input, PasswordInput } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { ApiError } from '../lib/api'

interface LocationState {
  from?: {
    pathname?: string
    search?: string
  }
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const state = location.state as LocationState | null
  const redirectPath = state?.from?.pathname
    ? `${state.from.pathname}${state.from.search ?? ''}`
    : '/'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)
    setInfoMessage(null)
    setIsSubmitting(true)

    try {
      await login({ email: email.trim(), password })
      navigate(redirectPath, { replace: true })
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Could not sign in right now. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Card
      as="section"
      aria-labelledby="login-heading"
      padding="xl"
      className="flex w-full max-w-md flex-col gap-gutter-lg"
    >
      <header className="flex flex-col gap-gutter-xs">
        <h1 id="login-heading" className="font-headline text-headline-lg text-on-surface">
          Welcome back
        </h1>
        <p className="text-pretty font-body text-body-md text-on-surface-variant">
          Sign in to continue your chapters, AI tutor sessions, and scored assessments.
        </p>
      </header>

      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
        <Field id="login-email" label="Email address">
          <Input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            disabled={isSubmitting}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="daniel.okafor@university.edu"
          />
        </Field>

        <Field
          id="login-password"
          label="Password"
          trailing={
            <a
              href="#forgot-password"
              onClick={(e) => {
                e.preventDefault()
                setErrorMessage(null)
                setInfoMessage('Password reset emails are not configured yet in this environment.')
              }}
              className="font-body text-label-sm text-primary hover:underline"
            >
              Forgot password?
            </a>
          }
        >
          <PasswordInput
            id="login-password"
            required
            autoComplete="current-password"
            disabled={isSubmitting}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
          />
        </Field>

        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-gutter-sm rounded-md border border-error/25 bg-error-container px-gutter-md py-gutter-sm font-body text-body-md text-on-error-container"
          >
            <Icon name="error" className="mt-0.5 shrink-0 text-[18px]" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {infoMessage ? (
          <p role="status" className="font-body text-body-md text-primary">
            {infoMessage}
          </p>
        ) : null}

        <Button type="submit" variant="primary" size="lg" fullWidth disabled={isSubmitting}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <div className="flex items-center gap-gutter-md">
        <span className="h-px flex-1 bg-outline-variant" />
        <span className="font-body text-label-sm text-on-surface-variant">or</span>
        <span className="h-px flex-1 bg-outline-variant" />
      </div>

      <Button
        type="button"
        variant="secondary"
        size="lg"
        fullWidth
        disabled={isSubmitting}
        onClick={() => {
          setErrorMessage(null)
          setInfoMessage('Google sign-in is not configured yet. Please use your email and password.')
        }}
      >
        <Icon name="passkey" className="text-[18px] text-primary" />
        <span>Continue with Google</span>
      </Button>

      <footer className="border-t border-surface-container pt-gutter-sm text-center">
        <p className="font-body text-body-md text-on-surface-variant">
          New to VerveLearn?{' '}
          <Link to="/register" className="font-medium text-primary hover:underline">
            Create an account
          </Link>
        </p>
      </footer>
    </Card>
  )
}
