'use client'
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Info, XCircle } from 'lucide-react'

type Kind = 'success' | 'error' | 'info'
interface Toast {
  id: number
  kind: Kind
  text: string
}
interface ToastCtx {
  toast: (text: string, kind?: Kind) => void
  success: (text: string) => void
  error: (text: string) => void
}
const Ctx = createContext<ToastCtx | null>(null)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const toast = useCallback((text: string, kind: Kind = 'info') => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x.slice(-4), { id, kind, text }])
    window.setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'error' ? 6000 : 3500)
  }, [])
  const value = useMemo(
    () => ({ toast, success: (t: string) => toast(t, 'success'), error: (t: string) => toast(t, 'error') }),
    [toast]
  )
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-6 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-2 print:hidden">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8 }}
              className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-panel-2/95 px-4 py-2 text-sm text-white shadow-xl backdrop-blur"
            >
              {t.kind === 'success' && <CheckCircle2 className="h-4 w-4 text-lime" />}
              {t.kind === 'error' && <XCircle className="h-4 w-4 text-danger" />}
              {t.kind === 'info' && <Info className="h-4 w-4 text-teal" />}
              <span>{t.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  )
}

export function useToast() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useToast must be used within ToastProvider')
  return c
}
