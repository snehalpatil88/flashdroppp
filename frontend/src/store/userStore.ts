import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { User } from '../types'

interface UserStore {
  user: User | null
  setUser: (u: User) => void
  clearUser: () => void
}

export const useUserStore = create<UserStore>()(
  persist(
    set => ({
      user: null,
      setUser: u => set({ user: u }),
      clearUser: () => set({ user: null }),
    }),
    { name: 'flashdrop-v2-user' }
  )
)
