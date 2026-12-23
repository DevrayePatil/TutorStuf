import { Link } from 'react-router'
import { Icon } from './Icon'

export interface BrandMarkProps {
  to?: string
  size?: 'sm' | 'md'
}

export function BrandMark({ to = '/', size = 'sm' }: BrandMarkProps) {
  const boxClass = size === 'md' ? 'h-10 w-10' : 'h-9 w-9'
  const iconClass = size === 'md' ? 'text-[22px]' : 'text-[20px]'
  const textClass = size === 'md' ? 'text-headline-md' : 'text-title-lg'

  return (
    <Link
      to={to}
      className="inline-flex items-center gap-gutter-sm rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span
        className={`inline-flex items-center justify-center rounded-md bg-primary text-on-primary ${boxClass}`}
      >
        <Icon name="school" className={iconClass} />
      </span>
      <span className={`font-headline text-on-surface ${textClass}`}>
        VerveLearn
      </span>
    </Link>
  )
}
