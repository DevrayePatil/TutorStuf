export type StudyTrack = 'premed' | 'engineering' | 'cs' | 'business'
export type UserRole = 'user' | 'admin'

export const STUDY_TRACK_LABELS: Record<StudyTrack, string> = {
  premed: 'STEM & Pre-Med Sciences',
  engineering: 'Engineering & Physics',
  cs: 'Computer Science & Math',
  business: 'Economics & Quantitative',
}

export interface User {
  id: string
  name: string
  email: string
  study_track: StudyTrack
  role: UserRole
  created_at: string
}

export interface AuthResponse {
  user: User
  access_token: string
  refresh_token?: string | null
  token_type: 'bearer'
  expires_in: number
}

export interface LoginInput {
  email: string
  password: string
}

export interface RegisterInput {
  name: string
  email: string
  study_track: StudyTrack
  password: string
}

export interface UpdateProfileInput {
  name?: string
  study_track?: StudyTrack
}

export function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'VL'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}
