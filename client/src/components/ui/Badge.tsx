import type { ReactNode } from 'react'
import { Icon } from './Icon'

export type BadgeVariant = 'success' | 'warning' | 'neutral' | 'error' | 'numeric'

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  success: 'bg-surface-variant text-primary',
  warning: 'bg-secondary-container text-on-secondary-container',
  neutral: 'bg-surface-container-low border border-outline-variant text-on-surface',
  error: 'bg-error-container text-on-error-container',
  numeric: 'min-w-[24px] h-6 bg-primary text-on-primary font-metric tabular-nums',
}

export interface BadgeProps {
  variant?: BadgeVariant
  icon?: string
  iconSize?: string
  iconClassName?: string
  className?: string
  children: ReactNode
}

export function Badge({
  variant = 'neutral',
  icon,
  iconSize = 'text-[14px]',
  iconClassName = '',
  className = '',
  children,
}: BadgeProps) {
  const paddingClass = variant === 'numeric' ? 'px-gutter-sm' : 'px-gutter-md py-gutter-xs'
  return (
    <span
      role="status"
      className={`inline-flex items-center justify-center gap-gutter-xs rounded-full font-body text-label-sm ${paddingClass} ${BADGE_CLASSES[variant]} ${className}`.trim()}
    >
      {icon ? <Icon name={icon} className={`${iconSize} ${iconClassName}`.trim()} /> : null}
      <span>{children}</span>
    </span>
  )
}

export function StatusDot({ label, className = '' }: { label: string; className?: string }) {
  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-accent ${className}`.trim()}
    />
  )
}
