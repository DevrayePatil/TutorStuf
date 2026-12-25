import { Outlet } from 'react-router'
import { useAuth } from '../../context/useAuth'
import { ButtonLink, Card, Icon } from '../ui'

export function RequireAdmin() {
  const { user } = useAuth()

  if (user?.role !== 'admin') {
    return (
      <section aria-labelledby="admin-required-heading" className="mx-auto w-full max-w-xl py-gutter-xl">
        <Card padding="xl" className="flex flex-col items-center gap-gutter-md text-center">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-error-container text-on-error-container">
            <Icon name="lock" className="text-[28px]" />
          </span>

          <div className="flex flex-col gap-gutter-xs">
            <h1 id="admin-required-heading" className="font-headline text-headline-md text-on-surface">
              Admin access required
            </h1>
            <p className="text-pretty font-body text-body-md text-on-surface-variant">
              Only administrators can upload or delete PDF books. You can still browse and read books already in the library.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-gutter-sm pt-gutter-xs">
            <ButtonLink to="/books" variant="primary" size="md">
              <Icon name="menu_book" className="text-[18px]" />
              <span>Browse books</span>
            </ButtonLink>
            <ButtonLink to="/" variant="secondary" size="md">
              Back to library
            </ButtonLink>
          </div>
        </Card>
      </section>
    )
  }

  return <Outlet />
}
