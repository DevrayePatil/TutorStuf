# React 19 & React Router v8 Reference

## React Router v8 Imports

Always import from `'react-router'`:

```tsx
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Outlet,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router'
```

## Nested Layout & Dynamic Route Pattern

```tsx
import { BrowserRouter, Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { CourseDetail } from './pages/CourseDetail'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="courses/:courseId" element={<CourseDetail />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
```

Inside `CourseDetail.tsx`:

```tsx
import { useParams } from 'react-router'

export function CourseDetail() {
  const { courseId } = useParams<{ courseId: string }>()
  return <h1>Course {courseId}</h1>
}
```

## `verbatimModuleSyntax` & `erasableSyntaxOnly`

Prefer `as const` objects and union types over `enum`:

```ts
import type { ReactNode } from 'react'

export const Status = {
  Idle: 'idle',
  Loading: 'loading',
  Ready: 'ready',
} as const

export type StatusValue = (typeof Status)[keyof typeof Status]

export interface CardProps {
  title: string
  status: StatusValue
  children: ReactNode
}
```

## React 19 Ergonomics

- **Pass `ref` as a regular prop** instead of wrapping components in `forwardRef`.
- **Use `type="button"`** explicitly on buttons that do not submit a form.
- **Keep hooks pure**: call hooks only at the top level of React components or custom `use*` hooks.
- **Separate utilities/constants** from component files when exporting non-components so `react/only-export-components` stays quiet.
- **Async form handling**: use `useActionState` / `useOptimistic` where appropriate for React 19 form mutations instead of manual `isSubmitting` boilerplate.
