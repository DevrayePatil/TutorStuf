import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../context/useAuth'
import { LEARNER_PROFILE } from '../../data/learningData'
import { getUserInitials } from '../../types/auth'
import { Badge, BrandMark, Button, ButtonLink, Icon } from '../ui'

const NAV_ITEMS = [
  { to: '/', label: 'My learning', match: (pathname: string) => pathname === '/' || pathname.startsWith('/subjects') && !pathname.includes('/assessment') },
  { to: '/subjects/orgo2/chapters/7/assessment', label: 'Assessments', match: (pathname: string) => pathname.includes('/assessment') },
  { to: '/profile', label: 'Profile', match: (pathname: string) => pathname.startsWith('/profile') },
]

export function AppShell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const displayName = user?.name ?? LEARNER_PROFILE.name
  const initials = getUserInitials(displayName)

  async function handleSignOut() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface text-on-surface">
      <header className="sticky top-0 z-30 border-b border-outline-variant bg-surface-container-lowest">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-gutter-lg px-gutter-md sm:px-gutter-xl">
          <div className="flex items-center gap-gutter-xl">
            <BrandMark to="/" />

            <nav aria-label="Primary navigation" className="hidden items-center gap-gutter-xs md:flex">
              {NAV_ITEMS.map((item) => {
                const isActive = item.match(pathname)
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    aria-current={isActive ? 'page' : undefined}
                    className={`rounded-md px-gutter-md py-gutter-sm font-body text-label-lg transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      isActive
                        ? 'bg-surface-variant text-primary'
                        : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                    }`}
                  >
                    {item.label}
                  </NavLink>
                )
              })}
            </nav>
          </div>

          <div className="flex items-center gap-gutter-sm sm:gap-gutter-md">
            <Badge variant="warning" icon="local_fire_department" iconSize="text-[16px]" className="hidden sm:inline-flex">
              <span className="tabular-nums">{LEARNER_PROFILE.streakLabel}</span>
            </Badge>

            <ButtonLink to="/subjects/orgo2/chapters/7/assessment" variant="primary" size="lg" className="hidden sm:inline-flex">
              <Icon name="play_arrow" className="text-[18px]" />
              <span>Continue test</span>
            </ButtonLink>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleSignOut()}
              className="hidden sm:inline-flex"
            >
              <Icon name="logout" className="text-[18px]" />
              <span>Sign out</span>
            </Button>

            <Link
              to="/profile"
              aria-label={`View ${displayName}'s profile`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-outline-variant bg-surface-variant font-headline text-label-lg text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {initials}
            </Link>
          </div>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-gutter-xs overflow-x-auto border-t border-surface-container px-gutter-md py-gutter-xs md:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = item.match(pathname)
            return (
              <NavLink
                key={item.to}
                to={item.to}
                aria-current={isActive ? 'page' : undefined}
                className={`shrink-0 rounded-md px-gutter-md py-gutter-xs font-body text-label-sm transition-colors duration-[120ms] ease-out ${
                  isActive
                    ? 'bg-surface-variant text-primary'
                    : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                }`}
              >
                {item.label}
              </NavLink>
            )
          })}
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="ml-auto shrink-0 cursor-pointer rounded-md px-gutter-sm py-gutter-xs font-body text-label-sm text-on-surface-variant hover:text-primary"
          >
            Sign out
          </button>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-xl px-gutter-md py-gutter-lg sm:px-gutter-xl sm:py-gutter-xl">
        <Outlet />
      </main>
    </div>
  )
}
