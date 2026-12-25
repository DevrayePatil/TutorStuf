import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { getUserInitials } from '../../types/auth'
import { Badge, Icon } from '../ui'

export interface ProfileMenuProps {
  displayName: string
  email?: string
  isAdmin?: boolean
  isProfileActive: boolean
  onSignOut: () => void
}

export function ProfileMenu({
  displayName,
  email,
  isAdmin = false,
  isProfileActive,
  onSignOut,
}: ProfileMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const initials = getUserInitials(displayName)

  useEffect(() => {
    if (!isOpen) return

    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  function handleSignOutClick() {
    setIsOpen(false)
    onSignOut()
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label={`Open account menu for ${displayName}`}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border font-headline text-label-lg transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
          isOpen || isProfileActive
            ? 'border-primary bg-primary text-on-primary'
            : 'border-outline-variant bg-surface-variant text-primary hover:border-primary'
        }`}
      >
        {initials}
      </button>

      {isOpen ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Account menu"
          className="absolute right-0 z-40 mt-gutter-sm w-64 origin-top-right rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-xs shadow-lg"
        >
          <div className="flex flex-col gap-gutter-xs px-gutter-md py-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="truncate font-headline text-title-md text-on-surface">
                {displayName}
              </span>
              {isAdmin ? <Badge variant="warning">Admin</Badge> : null}
            </div>
            {email ? (
              <span className="truncate font-body text-label-sm text-on-surface-variant">
                {email}
              </span>
            ) : null}
          </div>

          <div role="separator" className="my-gutter-xs h-px bg-surface-container" />

          <Link
            to="/profile"
            role="menuitem"
            onClick={() => setIsOpen(false)}
            className={`flex items-center gap-gutter-sm rounded-lg px-gutter-md py-gutter-sm font-body text-label-lg transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isProfileActive
                ? 'bg-surface-variant text-primary'
                : 'text-on-surface hover:bg-surface-container-low'
            }`}
          >
            <Icon name="person" className="text-[18px]" />
            <span>Profile</span>
          </Link>

          <div role="separator" className="my-gutter-xs h-px bg-surface-container" />

          <button
            type="button"
            role="menuitem"
            onClick={handleSignOutClick}
            className="flex w-full cursor-pointer items-center gap-gutter-sm rounded-lg px-gutter-md py-gutter-sm text-left font-body text-label-lg text-on-surface transition-colors duration-[120ms] ease-out hover:bg-error-container hover:text-on-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Icon name="logout" className="text-[18px]" />
            <span>Sign out</span>
          </button>
        </div>
      ) : null}
    </div>
  )
}
