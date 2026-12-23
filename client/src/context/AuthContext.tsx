import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { apiRequest } from '../lib/api'
import type {
  AuthResponse,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
  User,
} from '../types/auth'
import { AuthContext } from './authContextDef'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true

    async function loadSession() {
      try {
        const currentUser = await apiRequest<User>('/api/auth/me')
        if (active) {
          setUser(currentUser)
        }
      } catch {
        if (active) {
          setUser(null)
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void loadSession()
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (input: LoginInput): Promise<User> => {
    const data = await apiRequest<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    })
    setUser(data.user)
    return data.user
  }, [])

  const register = useCallback(async (input: RegisterInput): Promise<User> => {
    const data = await apiRequest<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    })
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiRequest<void>('/api/auth/logout', { method: 'POST' })
    } finally {
      setUser(null)
    }
  }, [])

  const updateProfile = useCallback(async (input: UpdateProfileInput): Promise<User> => {
    const updated = await apiRequest<User>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
    setUser(updated)
    return updated
  }, [])

  const value = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      login,
      register,
      logout,
      updateProfile,
    }),
    [user, isLoading, login, register, logout, updateProfile],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
