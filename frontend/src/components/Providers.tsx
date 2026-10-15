'use client'
import { AuthProvider } from '@/context/AuthContext'
import { ToastProvider } from '@/context/ToastContext'
import { RouteTransitionProvider } from '@/context/RouteTransitionContext'

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>
        <RouteTransitionProvider>{children}</RouteTransitionProvider>
      </ToastProvider>
    </AuthProvider>
  )
}
