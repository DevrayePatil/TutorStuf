import { useState } from 'react'
import type { ComponentProps, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { Icon } from './Icon'

const CONTROL_BASE =
  'w-full rounded-md border border-outline-variant bg-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-on-surface placeholder:text-on-surface-variant transition-colors duration-[120ms] ease-out focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-surface-container-high disabled:text-on-surface-variant'

export interface FieldProps {
  id: string
  label: string
  trailing?: ReactNode
  children: ReactNode
}

export function Field({ id, label, trailing, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-gutter-sm">
        <label htmlFor={id} className="font-body text-label-lg text-on-surface">
          {label}
        </label>
        {trailing}
      </div>
      {children}
    </div>
  )
}

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={`${CONTROL_BASE} ${className}`.trim()} {...props} />
}

export function PasswordInput({ className = '', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="relative flex items-center">
      <input
        type={visible ? 'text' : 'password'}
        className={`${CONTROL_BASE} pr-11 ${className}`.trim()}
        {...props}
      />
      <button
        type="button"
        aria-label={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible((prev) => !prev)}
        className="absolute right-3 inline-flex cursor-pointer items-center justify-center rounded-sm text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Icon name={visible ? 'visibility_off' : 'visibility'} className="text-[20px]" />
      </button>
    </div>
  )
}

export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${CONTROL_BASE} cursor-pointer pr-gutter-xl ${className}`.trim()} {...props}>
      {children}
    </select>
  )
}
