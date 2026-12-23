---
name: tailwind-css
description: >-
  Guides styling, theming, responsive layouts, and UI polish using Tailwind CSS v4 with
  @tailwindcss/vite in this TeachStuf React project. Use when building UI components,
  editing src/index.css, defining design tokens, handling dark mode or responsive layouts,
  or troubleshooting Tailwind v4 classes.
---

# Tailwind CSS v4 (TeachStuf)

This project uses **Tailwind CSS v4** (`^4.3.5`) via `@tailwindcss/vite` (`^4.3.5`) configured in `vite.config.ts`.

## Core v4 Rules (Avoid v3 Patterns)

- **CSS-first config**: `src/index.css` starts with `@import "tailwindcss";`. Do **not** create `tailwind.config.js` or `postcss.config.js`, and do **not** use `@tailwind base/components/utilities`.
- **Design tokens**: Define custom colors, fonts, spacing, radii, and shadows inside `@theme { ... }` in `src/index.css`.
- **Dynamic class names**: Never interpolate partial class names (e.g. `` `bg-${color}-500` ``); map variants with a complete static lookup object so Tailwind detects every class at build time.
- **Class ordering & cleanliness**: Keep classes readable and grouped (layout → box model/spacing → typography → visual/color → borders/effects → states/transitions). Avoid redundant or conflicting utilities.
- **No unnecessary custom CSS**: Prefer utility classes; reserve `src/index.css` for `@import "tailwindcss";`, `@theme`, base resets inside `@layer base`, and genuinely reusable `@utility` definitions.

## Styling Workflow

1. Reuse the centralized **VerveLearn** design tokens defined in `src/index.css` (`surface`, `surface-container-lowest`, `surface-container-low`, `surface-variant`, `on-surface`, `on-surface-variant`, `outline-variant`, `primary`, `secondary`, `accent`, `gutter-*`, `font-display`, `font-headline`, `font-body`, `font-metric`, and `rounded-xl`/`md`/`full`) — do not hardcode raw hex values or revert to `indigo-*`/`slate-*`.
2. Design mobile-first using base classes and progressive breakpoints (`sm:`, `md:`, `lg:`, `xl:`).
3. Include interactive and accessibility states on every clickable control:
   - `hover:*` feedback
   - `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600`
   - `disabled:cursor-not-allowed disabled:opacity-50`
   - `transition-colors` or `transition-all` where smooth feedback helps
4. For `@theme` tokens, v3→v4 utility renames (`shadow-xs`, `bg-linear-to-*`, `ring-3`, etc.), variant maps, and container/layout patterns, read [v4-theme-and-patterns.md](./references/v4-theme-and-patterns.md).

## Verification

Run the production build and inspect the generated CSS bundle size to confirm Tailwind compiles cleanly with zero syntax issues:

```bash
pnpm run lint
pnpm run build
```

Verify that `dist/assets/index-*.css` is emitted and that new components render properly across mobile and desktop viewports.
