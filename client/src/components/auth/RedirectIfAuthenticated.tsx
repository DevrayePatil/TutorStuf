import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../../context/useAuth'

interface LocationState {
  from?: {
    pathname?: string
    search?: string
  }
}

export function RedirectIfAuthenticated() {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()
  const state = location.state as LocationState | null
  const redirectPath = state?.from?.pathname
    ? `${state.from.pathname}${state.from.search ?? ''}`
    : '/'

  if (isLoading) {
    return (
      <main
        aria-busy="true"
        aria-label="Checking session"
        className="flex min-h-screen flex-col items-center justify-center gap-gutter-sm bg-surface px-gutter-md text-on-surface-variant"
      >
        <span
          aria-hidden="true"
          className="h-7 w-7 animate-spin rounded-full border-2 border-outline-variant border-t-primary"
        />
        <p className="font-body text-body-md">Checking your session…</p>
      </main>
    )
  }

  if (isAuthenticated) {
    return <Navigate to={redirectPath} replace />
  }

  return <Outlet />
}
