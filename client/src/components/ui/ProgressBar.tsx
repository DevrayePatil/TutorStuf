export interface ProgressBarProps {
  value: number
  label: string
  tone?: 'primary' | 'accent'
  height?: 'sm' | 'md'
}

export function ProgressBar({
  value,
  label,
  tone = 'primary',
  height = 'sm',
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value))
  const barClass = tone === 'accent' ? 'bg-accent' : 'bg-primary'
  const heightClass = height === 'md' ? 'h-2.5' : 'h-2'

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`w-full overflow-hidden rounded-full bg-surface-container ${heightClass}`}
    >
      <div
        className={`h-full rounded-full transition-all duration-[220ms] ease-out ${barClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  )
}
