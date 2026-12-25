export interface ProgressBarProps {
  value?: number
  label: string
  tone?: 'primary' | 'accent'
  height?: 'sm' | 'md'
  indeterminate?: boolean
  animated?: boolean
}

export function ProgressBar({
  value = 0,
  label,
  tone = 'primary',
  height = 'sm',
  indeterminate = false,
  animated = false,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value))
  const barClass = tone === 'accent' ? 'bg-accent' : 'bg-primary'
  const heightClass = height === 'md' ? 'h-2.5' : 'h-2'

  if (indeterminate) {
    return (
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`relative w-full overflow-hidden rounded-full bg-surface-container ${heightClass}`}
      >
        <div
          className={`h-full w-[35%] rounded-full motion-safe:animate-progress-indeterminate ${barClass}`}
        />
      </div>
    )
  }

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`relative w-full overflow-hidden rounded-full bg-surface-container ${heightClass}`}
    >
      <div
        className={`h-full rounded-full transition-all duration-[220ms] ease-out ${barClass} ${
          animated && clamped < 100 ? 'motion-safe:animate-pulse' : ''
        }`.trim()}
        style={{ width: `${clamped}%` }}
      />
    </div>
  )
}
