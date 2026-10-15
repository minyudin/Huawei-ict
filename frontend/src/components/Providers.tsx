'use client'
import { AuthProvider } from '@/context/AuthContext'
import { RouteTransitionProvider } from '@/context/RouteTransitionContext'

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <RouteTransitionProvider>{children}</RouteTransitionProvider>
    </AuthProvider>
  )
}
