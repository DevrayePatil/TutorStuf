---
name: ui-design
description: >-
  Guides visual design, VerveLearn design tokens, typography, color contrast, spacing rhythm,
  responsive layouts, accessibility, and interactive states when designing or polishing
  UI screens and components in TeachStuf. Use when creating new pages, redesigning views,
  defining brand/theme tokens, reviewing visual hierarchy, or refining UI/UX polish.
---

# UI Design — VerveLearn Design System

Apply the centralized **VerveLearn Design System** alongside the `react-development` and `tailwind-css` skills so every screen stays warm, calm, legible, and cohesive.

## Design Principles

- **Minimalism with tonal layering**: Use warm ivory-paper surfaces (`bg-surface`), crisp white cards (`bg-surface-container-lowest`), and soft sage-ivory panels (`bg-surface-container-low`) with subtle `border-outline-variant` hairlines rather than heavy shadows.
- **Clarity first**: Every screen has one clear focal point, one primary Forest Emerald action (`bg-primary`), and generous breathing room anchored to `max-w-7xl px-gutter-md sm:px-gutter-xl`.
- **Purposeful color roles**: Reserve Forest Emerald (`primary`) for verified mastery, primary actions, and completed subjects; reserve Amber Ochre (`secondary` / `accent`) for active learning streaks, progress bars, and in-progress milestones.
- **Accessible by default**: Maintain WCAG AA contrast, visible `focus-visible:ring-2 focus-visible:ring-primary` outlines, semantic landmarks, and explicit labels on controls.
- **Consistent voice**: Encouraging, evidence-based, sentence case. Prefer "Subject" (not "Course"), "Assessment" (not "Quiz"), "Strong points", and tabular numeric scores (`font-metric tabular-nums`).

## Centralized System Locations

- **Tokens**: `src/index.css` (`@theme` semantic palette, typography, spacing, radii, motion, plus `.dark` overrides).
- **Fonts & Icons**: `index.html` (`Outfit`, `Hanken Grotesk`, `Source Code Pro`, and `Material Symbols Outlined`).
- **UI Primitives**: `src/components/ui/` (`Badge`, `BrandMark`, `Button`, `ButtonLink`, `Card`, `Field`, `Icon`, `Input`, `PasswordInput`, `ProgressBar`, `Select`, `StatusDot`, `Tabs`).
- **Shells**: `src/components/layout/AppShell.tsx` (workspace header + nav) and `src/components/layout/AuthLayout.tsx` (centered auth pages).

## Workflow: Designing or Building a Screen

1. Reuse primitives from `src/components/ui/` before introducing custom button, badge, card, tab, or form markup.
2. Never hardcode raw hex values in components — use semantic tokens (`bg-surface-container-lowest`, `text-on-surface-variant`, `border-outline-variant`, `bg-primary`, `bg-secondary-container`, etc.).
3. Reference [design-tokens-and-components.md](./references/design-tokens-and-components.md) for the exact palette, type scale, radii, motion, and state checklist.
4. Design mobile-first and verify layout at mobile (`375px`), tablet (`768px`), and desktop (`1280px`).
5. Run checks after changes:
   ```bash
   pnpm run lint
   pnpm run build
   ```
   Render modified pages in the browser when verifying visual polish.
