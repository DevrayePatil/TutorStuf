import { Icon } from './Icon'

export interface TabOption<T extends string> {
  id: T
  label: string
  icon?: string
}

export interface TabsProps<T extends string> {
  ariaLabel: string
  options: TabOption<T>[]
  value: T
  onChange: (value: T) => void
  variant?: 'segmented' | 'pills'
}

export function Tabs<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
  variant = 'segmented',
}: TabsProps<T>) {
  if (variant === 'pills') {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex flex-wrap items-center gap-gutter-xs"
      >
        {options.map((option) => {
          const isSelected = option.id === value
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onChange(option.id)}
              className={`inline-flex cursor-pointer items-center gap-gutter-xs rounded-full px-gutter-md py-gutter-sm font-body text-label-lg tabular-nums transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isSelected
                  ? 'bg-primary text-on-primary'
                  : 'border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
              }`}
            >
              {option.icon ? <Icon name={option.icon} className="text-[18px]" /> : null}
              <span>{option.label}</span>
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap items-center gap-gutter-xs rounded-lg border border-outline-variant bg-surface-container-low p-gutter-xs"
    >
      {options.map((option) => {
        const isSelected = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={isSelected}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onChange(option.id)}
            className={`inline-flex cursor-pointer items-center gap-gutter-xs rounded-md px-gutter-md py-gutter-sm font-body text-label-lg tabular-nums transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isSelected
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            {option.icon ? <Icon name={option.icon} className="text-[18px]" /> : null}
            <span>{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
