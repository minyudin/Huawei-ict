'use client'
import { Suspense } from 'react'
import LoginScreen from '@/components/site/LoginScreen'
import '@/styles/harmonyos.css'

// Sign-in / register page — implemented in components/site/LoginScreen.tsx (landing page styles, scoped .mg-site).
export default function LoginPage() {
  return (
    <Suspense>
      <LoginScreen />
    </Suspense>
  )
}
