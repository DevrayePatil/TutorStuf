import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../context/useAuth'
import { LEARNER_PROFILE } from '../../data/learningData'
import { Badge, BrandMark } from '../ui'
import { ProfileMenu } from './ProfileMenu'

const LIBRARY_NAV_ITEM = {
  to: '/',
  label: 'Library',
  match: (pathname: string) =>
    pathname === '/' ||
    pathname === '/library' ||
    pathname === '/books' ||
    (pathname.startsWith('/books/') && !pathname.startsWith('/books/upload')),
}

const MY_LEARNING_NAV_ITEM = {
  to: '/subjects',
  label: 'My learning',
  match: (pathname: string) => pathname.startsWith('/subjects') && !pathname.includes('/assessment'),
}

const ASSESSMENTS_NAV_ITEM = {
  to: '/subjects/orgo2/chapters/7/assessment',
  label: 'Assessments',
  match: (pathname: string) => pathname.includes('/assessment'),
}

const ADMIN_UPLOAD_NAV_ITEM = {
  to: '/books/upload',
  label: 'Upload book',
  match: (pathname: string) => pathname.startsWith('/books/upload'),
}

const LEARNER_NAV_ITEMS = [
  LIBRARY_NAV_ITEM,
  MY_LEARNING_NAV_ITEM,
  ASSESSMENTS_NAV_ITEM,
]

const ADMIN_NAV_ITEMS = [
  LIBRARY_NAV_ITEM,
  ADMIN_UPLOAD_NAV_ITEM,
]

export function AppShell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const isAdmin = user?.role === 'admin'
  const navItems = isAdmin ? ADMIN_NAV_ITEMS : LEARNER_NAV_ITEMS

  const displayName = user?.name ?? LEARNER_PROFILE.name
  const isProfileActive = pathname.startsWith('/profile')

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
              {navItems.map((item) => {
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
            {!isAdmin ? (
              <Badge variant="warning" icon="local_fire_department" iconSize="text-[16px]" className="hidden sm:inline-flex">
                <span className="tabular-nums">{LEARNER_PROFILE.streakLabel}</span>
              </Badge>
            ) : null}

            <ProfileMenu
              displayName={displayName}
              email={user?.email}
              isAdmin={isAdmin}
              isProfileActive={isProfileActive}
              onSignOut={() => void handleSignOut()}
            />
          </div>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-gutter-xs overflow-x-auto border-t border-surface-container px-gutter-md py-gutter-xs md:hidden"
        >
          {navItems.map((item) => {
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
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-xl px-gutter-md py-gutter-lg sm:px-gutter-xl sm:py-gutter-xl">
        <Outlet />
      </main>
    </div>
  )
}
