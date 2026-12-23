# VerveLearn Design Tokens & Component Specs

## Semantic Color Roles (`src/index.css`)

| Token | Light | Dark | Usage |
| :--- | :--- | :--- | :--- |
| `primary` / `on-primary` | `#004C22` / `#FFFFFF` | `#8BD79B` / `#003918` | Primary buttons, active badges, verified mastery |
| `primary-container` | `#166534` | `#166534` | Hover state for primary actions |
| `secondary` / `accent` | `#904D00` / `#D97707` | `#FFB77D` / `#D97707` | Active progress bars, mid-tier scores, learning focus |
| `secondary-container` | `#FFDCC3` | `#6E3900` | Streak & "Learning now" pills (`text-on-secondary-container`) |
| `error` / `error-container` | `#BA1A1A` / `#FFDAD6` | `#FFB4AB` / `#93000A` | Validation & incorrect concept-check feedback |
| `surface` / `background` | `#FAF8F5` | `#101410` | Warm ivory page canvas |
| `surface-container-lowest` | `#FFFFFF` | `#0B0F0B` | Primary cards, sticky header, inputs |
| `surface-container-low` | `#F3F2EC` | `#181D18` | Tonal cards, metric tiles, composer bars |
| `surface-container` | `#EBEFE8` | `#1C211C` | Progress tracks, dividers |
| `surface-variant` | `#DBE5D9` | `#404940` | Active nav items, success badges, selected options |
| `on-surface` / `on-surface-variant` | `#181D18` / `#404940` | `#E0E4DC` / `#BFC9BD` | Headings, body copy, metadata |
| `outline` / `outline-variant` | `#707A6F` / `#C4C8C1` | `#899388` / `#404940` | Subtle 1px card/control hairlines |

## Type Scale

| Role | Classes | Font |
| :--- | :--- | :--- |
| Display (`h1` hero) | `font-display text-display-lg-mobile md:text-display-lg` | Outfit 700 (`30px` / `40px`) |
| Page Headline | `font-headline text-headline-lg` | Outfit 600 (`28px`) |
| Section Headline | `font-headline text-headline-md` | Outfit 600 (`22px`) |
| Card Title | `font-headline text-title-lg` | Outfit 600 (`18px`) |
| Subheading | `font-headline text-title-md` | Outfit / Hanken Grotesk 600 (`16px`) |
| Body Large / Base | `font-body text-body-lg` / `font-body text-body-md` | Hanken Grotesk 400 (`16px` / `14px`) |
| Labels | `font-body text-label-lg` / `font-body text-label-sm` | Hanken Grotesk 600/500 (`14px` / `12px`) |
| Metrics & Scores | `font-metric text-metric-lg tabular-nums` / `text-metric-md` | Source Code Pro 700/600 (`28px` / `16px`) |

## Spacing, Shape & Motion

- **Spacing utilities**: `gutter-xs` (`4px`), `gutter-sm` (`8px`), `gutter-md` (`16px`), `gutter-lg` (`24px`), `gutter-xl` (`32px`), `section` (`40px`).
- **Radii**: Cards `rounded-xl` (`20px`), inner containers `rounded-lg` (`16px`), buttons/inputs/nav `rounded-md` (`12px`), pills/avatars `rounded-full`.
- **Motion**: State transitions `duration-[120ms] ease-out`; expandable panels & progress bars `duration-[220ms]`.

## Reusable UI Primitives (`src/components/ui/`)

- `Button` / `ButtonLink` — `variant="primary" | "secondary" | "soft" | "ghost" | "icon"`, `size="sm" | "md" | "lg"`, `fullWidth`
- `Badge` — `variant="success" | "warning" | "neutral" | "error" | "numeric"`, optional `icon`
- `Card` — `variant="elevated" | "tonal" | "highlight"`, `padding="none" | "md" | "lg" | "xl"`
- `Tabs` — `variant="segmented" | "pills"` with accessible `tablist`/`tab` roles
- `ProgressBar` — `tone="primary" | "accent"`, `height="sm" | "md"`
- `Field`, `Input`, `PasswordInput`, `Select`, `Icon`, `BrandMark`, `StatusDot`

## State Checklist

- Empty, loading, and error states provided with clear next actions.
- `tabular-nums` applied to scores, percentages, timers, and counters.
- Keyboard tab order and visible focus rings verified on all interactive elements.
- `type="button"` set on non-submit buttons; `aria-pressed`, `aria-expanded`, and `aria-current` set where applicable.
