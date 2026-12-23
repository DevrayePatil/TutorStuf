import { createContext } from 'react'
import type {
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
  User,
} from '../types/auth'

export interface AuthContextValue {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  login: (input: LoginInput) => Promise<User>
  register: (input: RegisterInput) => Promise<User>
  logout: () => Promise<void>
  updateProfile: (input: UpdateProfileInput) => Promise<User>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
