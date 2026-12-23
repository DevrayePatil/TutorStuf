# Tailwind CSS v4 Theme & Patterns Reference

## Defining Tokens in `src/index.css`

```css
@import "tailwindcss";

@theme {
  --color-brand-50: #eef2ff;
  --color-brand-600: #4f46e5;
  --color-brand-700: #4338ca;
  --font-sans: 'Inter', system-ui, -apple-system, sans-serif;
}

@layer base {
  body {
    @apply bg-slate-50 text-slate-900 antialiased;
  }
}
```

## Common v3 → v4 Utility Changes

| v3 Pattern | v4 Replacement |
| :--- | :--- |
| `shadow-sm` | `shadow-xs` (and `shadow` → `shadow-sm`) |
| `rounded-sm` | `rounded-xs` (and `rounded` → `rounded-sm`) |
| `bg-gradient-to-r` | `bg-linear-to-r` |
| `ring` (default 3px) | `ring-3` |
| `outline-none` | `outline-hidden` (use `focus-visible:outline-*` for a11y) |
| `!bg-red-500` | `bg-red-500!` (trailing `!` important modifier) |
| `flex-grow` / `flex-shrink` | `grow` / `shrink` |
| `overflow-ellipsis` | `text-ellipsis` |
| `@tailwind base;` etc. | `@import "tailwindcss";` |
| `tailwind.config.js` | `@theme { ... }` in CSS |

## Safe Variant Lookup Pattern

Keep full utility strings static so Tailwind's scanner always includes them:

```tsx
type ButtonVariant = 'primary' | 'secondary' | 'ghost'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-indigo-600 text-white hover:bg-indigo-700 focus-visible:outline-indigo-600',
  secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-slate-400',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-slate-400',
}

export function getButtonClasses(variant: ButtonVariant = 'primary') {
  return `inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]}`
}
```

## Dark Mode (Class-Based Opt-In)

Tailwind v4 uses `prefers-color-scheme` by default. If the app later adds a manual theme toggle, declare this in `src/index.css`:

```css
@custom-variant dark (&:where(.dark, .dark *));
```

## Reusable Layout Patterns

- **Page container**: `mx-auto w-full max-w-5xl px-4 sm:px-6`
- **Card surface**: `rounded-xl border border-slate-200 bg-white p-6 shadow-xs`
- **Responsive grid**: `grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3`
- **Sticky footer shell**: `flex min-h-screen flex-col` on root wrapper + `flex-1` on `<main>`
