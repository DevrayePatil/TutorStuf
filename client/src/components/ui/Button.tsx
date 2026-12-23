import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router'
import type { LinkProps } from 'react-router'

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'icon'
export type ButtonSize = 'sm' | 'md' | 'lg'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-on-primary hover:bg-primary-container focus-visible:ring-primary',
  secondary:
    'bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low focus-visible:ring-primary',
  soft:
    'bg-surface-variant text-primary hover:bg-surface-container focus-visible:ring-primary',
  ghost:
    'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low focus-visible:ring-primary',
  icon:
    'w-10 h-10 rounded-full bg-surface-container-low text-on-surface hover:bg-surface-container-high focus-visible:ring-primary',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-gutter-md py-gutter-xs text-label-sm rounded-md gap-gutter-xs',
  md: 'px-gutter-md py-gutter-sm text-label-lg rounded-md gap-gutter-sm',
  lg: 'px-gutter-lg py-gutter-sm text-label-lg rounded-md gap-gutter-sm',
}

const BASE_CLASSES =
  'inline-flex items-center justify-center font-body font-semibold transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-[0.98] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed disabled:active:scale-100'

function buildButtonClasses(variant: ButtonVariant, size: ButtonSize, fullWidth: boolean, className: string) {
  const sizeClass = variant === 'icon' ? '' : SIZE_CLASSES[size]
  const widthClass = fullWidth ? 'w-full' : ''
  return `${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${sizeClass} ${widthClass} ${className}`.trim()
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  children: ReactNode
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  type = 'button',
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buildButtonClasses(variant, size, fullWidth, className)}
      {...props}
    >
      {children}
    </button>
  )
}

export interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  children: ReactNode
}

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link
      className={buildButtonClasses(variant, size, fullWidth, className)}
      {...props}
    >
      {children}
    </Link>
  )
}
