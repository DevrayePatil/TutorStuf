import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../../context/useAuth'

function AuthLoadingScreen() {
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
      <p className="font-body text-body-md">Loading your workspace…</p>
    </main>
  )
}

export function RequireAuth() {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return <AuthLoadingScreen />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}
