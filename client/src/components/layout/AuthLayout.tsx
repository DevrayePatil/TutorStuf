import { Outlet } from 'react-router'
import { BrandMark } from '../ui'

export function AuthLayout() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-gutter-lg bg-surface px-gutter-md py-gutter-xl sm:px-gutter-xl">
      <BrandMark to="/" size="md" />
      <Outlet />
    </main>
  )
}
