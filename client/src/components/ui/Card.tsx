import type { HTMLAttributes, ReactNode } from 'react'

export type CardVariant = 'elevated' | 'tonal' | 'highlight'
export type CardPadding = 'none' | 'md' | 'lg' | 'xl'

const VARIANT_CLASSES: Record<CardVariant, string> = {
  elevated: 'bg-surface-container-lowest border border-outline-variant',
  tonal: 'bg-surface-container-low border border-outline-variant',
  highlight: 'bg-surface-container-lowest border-2 border-primary',
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  md: 'p-gutter-md',
  lg: 'p-gutter-lg',
  xl: 'p-gutter-lg sm:p-gutter-xl',
}

export interface CardProps extends HTMLAttributes<HTMLElement> {
  variant?: CardVariant
  padding?: CardPadding
  as?: 'article' | 'section' | 'div' | 'aside'
  children: ReactNode
}

export function Card({
  variant = 'elevated',
  padding = 'lg',
  as: Tag = 'article',
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <Tag
      className={`rounded-xl ${VARIANT_CLASSES[variant]} ${PADDING_CLASSES[padding]} ${className}`.trim()}
      {...props}
    >
      {children}
    </Tag>
  )
}
