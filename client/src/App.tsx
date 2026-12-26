import { BrowserRouter, Route, Routes } from 'react-router'
import { RedirectIfAuthenticated } from './components/auth/RedirectIfAuthenticated'
import { RequireAdmin } from './components/auth/RequireAdmin'
import { RequireAuth } from './components/auth/RequireAuth'
import { AppShell } from './components/layout/AppShell'
import { AuthLayout } from './components/layout/AuthLayout'
import { AuthProvider } from './context/AuthContext'
import { LibraryProvider } from './context/LibraryContext'
import { AssessmentsPage } from './pages/AssessmentsPage'
import { BookDetailPage } from './pages/BookDetailPage'
import { BooksPage } from './pages/BooksPage'
import { ChapterAgentPage } from './pages/ChapterAgentPage'
import { ChapterAssessmentPage } from './pages/ChapterAssessmentPage'
import { ChapterDetailPage } from './pages/ChapterDetailPage'
import { LearnerProfilePage } from './pages/LearnerProfilePage'
import { LoginPage } from './pages/LoginPage'
import { NotFound } from './pages/NotFound'
import { RegisterPage } from './pages/RegisterPage'
import { SubjectChaptersPage } from './pages/SubjectChaptersPage'
import { SubjectLibraryPage } from './pages/SubjectLibraryPage'
import { UploadBookPage } from './pages/UploadBookPage'

function App() {
  return (
    <AuthProvider>
      <LibraryProvider>
        <BrowserRouter>
          <Routes>
            {/* Standalone Auth Pages (redirect home when signed in) */}
            <Route element={<RedirectIfAuthenticated />}>
              <Route element={<AuthLayout />}>
                <Route path="login" element={<LoginPage />} />
                <Route path="register" element={<RegisterPage />} />
              </Route>
            </Route>

            {/* Main Authenticated Workspace */}
            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route index element={<BooksPage />} />
                <Route path="library" element={<BooksPage />} />
                <Route path="subjects" element={<SubjectLibraryPage />} />
                <Route path="subjects/:subjectId" element={<SubjectChaptersPage />} />
                <Route
                  path="subjects/:subjectId/chapters/:chapterId"
                  element={<ChapterDetailPage />}
                />
                <Route
                  path="subjects/:subjectId/chapters/:chapterId/tutor"
                  element={<ChapterAgentPage />}
                />
                <Route
                  path="subjects/:subjectId/chapters/:chapterId/assessment"
                  element={<ChapterAssessmentPage />}
                />
                <Route path="books" element={<BooksPage />} />
                <Route path="assessments" element={<AssessmentsPage />} />
                <Route path="books/:bookId" element={<BookDetailPage />} />
                <Route element={<RequireAdmin />}>
                  <Route path="books/upload" element={<UploadBookPage />} />
                </Route>
                <Route path="profile" element={<LearnerProfilePage />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
      </LibraryProvider>
    </AuthProvider>
  )
}

export default App
