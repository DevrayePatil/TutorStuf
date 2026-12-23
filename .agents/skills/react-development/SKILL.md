---
name: react-development
description: >-
  Guides building, refactoring, and reviewing React 19, TypeScript, and React Router v8
  components, hooks, and pages in this TeachStuf Vite project. Use when creating new pages,
  reusable components, routes, state logic, or fixing React/TypeScript/oxlint issues.
---

# React Development (TeachStuf)

Follow these project-specific conventions when adding or updating React code in this repository.

## Project Stack & Constraints

- **React 19** (`^19.3.1`), **Vite 8** (`^8.4.5`), **TypeScript 7** (`~7.1.2`), **React Router 8** (`^8.5.5`).
- **Package manager**: `pnpm` (do not mix `npm` or `yarn` lockfiles).
- **TypeScript strictness** (`tsconfig.app.json`):
  - `verbatimModuleSyntax: true` — always use `import type` for type-only imports.
  - `erasableSyntaxOnly: true` — avoid TypeScript `enum`, `namespace`, and parameter properties; use union types or `as const` objects instead.
  - `noUnusedLocals: true` and `noUnusedParameters: true` — remove unused imports, variables, and params.
  - `allowImportingTsExtensions: true` — match the existing extensionless style used in `src/App.tsx`.
- **Linter** (`.oxlintrc.json`):
  - `react/rules-of-hooks`: `error`
  - `react/only-export-components`: `warn` (`allowConstantExport: true`) — keep non-component helpers, hooks, and types in separate modules if needed so Fast Refresh stays clean.

## Directory Conventions

- `src/pages/` — Route-level page components (named exports, one primary view per file).
- `src/components/` — Shared layout and reusable UI components (named exports).
- `src/App.tsx` — Central `<BrowserRouter>` and `<Routes>` registration.
- `src/index.css` — Tailwind CSS v4 entry point (`@import "tailwindcss";`) and `@theme` tokens.

## Workflow: Adding a New Page & Route

1. Create `src/pages/<PageName>.tsx` with a named export matching the filename.
2. Import route helpers (`Link`, `NavLink`, `useParams`, `useNavigate`, `Outlet`) from `'react-router'` — never `'react-router-dom'`.
3. Register the route inside the `<Route element={<Layout />}>` block in `src/App.tsx`.
4. Add a `<NavLink>` in `src/components/Layout.tsx` if it belongs in primary navigation.
5. For detailed React 19 + React Router v8 patterns (refs without `forwardRef`, `useActionState`, `use`, dynamic routes, active nav styling), read [routing-and-hooks.md](./references/routing-and-hooks.md).

## Component & State Guidelines

- Prefer small, single-purpose function components with explicit TypeScript prop types.
- Derive values during render instead of synchronizing redundant state inside `useEffect`.
- Reserve `useEffect` for synchronizing with external systems (DOM APIs, subscriptions, timers, network fetches with cleanup/abort).
- Always provide accessible markup: semantic landmarks (`<main>`, `<nav>`, `<header>`, `<section>`), `type="button"` on non-submit buttons, explicit labels for form controls, and keyboard focus styles.

## Verification

Run both commands after code changes and fix all reported errors or warnings:

```bash
pnpm run lint
pnpm run build
```

`pnpm run build` runs `tsc -b && vite build`, verifying both project TypeScript references and the production bundle.
