import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, Card, Field, Icon, Input, PasswordInput, Select } from '../components/ui'
import { useAuth } from '../context/useAuth'
import { ApiError } from '../lib/api'
import { STUDY_TRACK_LABELS } from '../types/auth'
import type { StudyTrack } from '../types/auth'

const TRACK_OPTIONS = Object.entries(STUDY_TRACK_LABELS) as [StudyTrack, string][]

export function RegisterPage() {
  const navigate = useNavigate()
  const { register } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [track, setTrack] = useState<StudyTrack>('premed')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)
    setInfoMessage(null)

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.')
      return
    }

    setIsSubmitting(true)
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        study_track: track,
        password,
      })
      navigate('/', { replace: true })
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Could not create your account right now. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Card
      as="section"
      aria-labelledby="register-heading"
      padding="xl"
      className="flex w-full max-w-md flex-col gap-gutter-lg"
    >
      <header className="flex flex-col gap-gutter-xs">
        <h1 id="register-heading" className="font-headline text-headline-lg text-on-surface">
          Create your account
        </h1>
        <p className="text-pretty font-body text-body-md text-on-surface-variant">
          Track completed subjects, uncover your strong points, and learn chapter by chapter.
        </p>
      </header>

      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
        <Field id="reg-name" label="Full name">
          <Input
            id="reg-name"
            type="text"
            required
            autoComplete="name"
            disabled={isSubmitting}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Daniel Okafor"
          />
        </Field>

        <Field id="reg-email" label="Email address">
          <Input
            id="reg-email"
            type="email"
            required
            autoComplete="email"
            disabled={isSubmitting}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="daniel.okafor@university.edu"
          />
        </Field>

        <Field id="reg-track" label="Primary study track">
          <Select
            id="reg-track"
            disabled={isSubmitting}
            value={track}
            onChange={(e) => setTrack(e.target.value as StudyTrack)}
          >
            {TRACK_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>

        <Field id="reg-password" label="Password">
          <PasswordInput
            id="reg-password"
            required
            minLength={8}
            autoComplete="new-password"
            disabled={isSubmitting}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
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
          {isSubmitting ? 'Creating account…' : 'Create account'}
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
          setInfoMessage('Google sign-up is not configured yet. Please register with your email and password.')
        }}
      >
        <Icon name="passkey" className="text-[18px] text-primary" />
        <span>Sign up with Google</span>
      </Button>

      <footer className="border-t border-surface-container pt-gutter-sm text-center">
        <p className="font-body text-body-md text-on-surface-variant">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </footer>
    </Card>
  )
}
