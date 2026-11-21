// =============================================================================
// LoginScreen — sign-in / register page in the landing page's visual language (scoped .mg-site styles).
//
//   left  (lg+): the hero gradient with the dot-lattice texture and particle blobs, the white logo, the ParticlePatch —
//                the 12-channel EMG patch rendered in the bubbles' particle material, floating — and the copy;
//                on phones it collapses into a gradient banner above the form;
//   right:       cream panel — back-to-home link, Sign in / Create account tabs (3px underline like the nav),
//                underline inputs whose rule turns into the teal → lime gradient on focus
//                field), a capsule submit button, one-click demo accounts and the disclaimer.
//
// Behaviour kept from the previous page: ?next= redirect after sign-in, ?expired notice, register → auto sign-in,
// demo accounts that fill in and sign in immediately.
// =============================================================================
'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Eye, EyeOff } from 'lucide-react'
import { api, errMsg } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useRouteTransition } from '@/context/RouteTransitionContext'
import { gsap } from './gsap'
import ParticlePatch from './ParticlePatch'
import '@/styles/site.css'

type Role = 'user' | 'researcher' | 'admin'

const ALL_DEMO: { u: string; p: string; role: string; note: string; icon: Role }[] = [
  { u: 'demo', p: 'demo123', role: 'User', note: 'personal monitoring', icon: 'user' },
  { u: 'researcher', p: 'research123', role: 'Researcher', note: 'datasets & evaluation', icon: 'researcher' },
  { u: 'admin', p: 'admin123', role: 'Administrator', note: 'devices & models', icon: 'admin' }
]

// Which one-click demo accounts the page offers. Set at build time: NEXT_PUBLIC_DEMO_ACCOUNTS=user,researcher
// (a deployment on the internet should not offer the administrator card, nor print passwords that were changed).
const SHOWN_DEMO = (process.env.NEXT_PUBLIC_DEMO_ACCOUNTS ?? 'user,researcher,admin').split(',').map((s) => s.trim())
const DEMO = ALL_DEMO.filter((d) => SHOWN_DEMO.includes(d.icon))

const GRADIENT = 'bg-gradient-to-r from-[#50B9AF] to-[#A6DB50]'

/** flat role avatar: white disc, teal figure, lime prop */
function RoleIcon({ role }: { role: Role }) {
  return (
    <svg viewBox="0 0 64 64" className="h-11 w-11 shrink-0" aria-hidden>
      <circle cx={32} cy={32} r={32} fill="#FFFFFF" />
      <circle cx={32} cy={24} r={9} fill="#50B9AF" />
      <path d="M16 50 a16 13 0 0 1 32 0 z" fill="#50B9AF" />
      {role === 'researcher' && (
        <>
          <circle cx={45} cy={41} r={7} fill="none" stroke="#A6DB50" strokeWidth={3.5} />
          <path d="M50 46 L55 51" stroke="#A6DB50" strokeWidth={4} strokeLinecap="round" />
        </>
      )}
      {role === 'admin' && <path d="M45 33 L53 36 V42 C53 47 49 50 45 52 C41 50 37 47 37 42 V36 Z" fill="#A6DB50" />}
    </svg>
  )
}

/** underline field; the rule becomes the site gradient while focused */
function Field({
  label,
  children,
  hint
}: {
  label: string
  children: React.ReactNode
  hint?: string
}) {
  return (
    <label className="login-item group block">
      <span className="flex items-baseline justify-between text-xs font-medium uppercase tracking-[0.2em] text-gray-dark/70">
        {label}
        {hint && <span className="normal-case tracking-normal text-gray-dark/50">{hint}</span>}
      </span>
      <span className="relative mt-2 block border-b-2 border-gray-dark/25">
        {children}
        <span
          aria-hidden
          className={`pointer-events-none absolute -bottom-[2px] left-0 h-[2px] w-full origin-left scale-x-0 transition-transform duration-500 group-focus-within:scale-x-100 ${GRADIENT}`}
        />
      </span>
    </label>
  )
}

const inputClass =
  'w-full border-0 bg-transparent pb-2 pt-1 text-md-1 font-normal text-gray-dark outline-none placeholder:text-gray-dark/35'

export default function LoginScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const next = params.get('next') || '/dashboard'
  const expired = params.get('expired')
  const { login } = useAuth()
  const transition = useRouteTransition()
  const rootRef = useRef<HTMLDivElement>(null)

  const [tab, setTab] = useState<'login' | 'register'>('login')
  const [username, setU] = useState('')
  const [password, setP] = useState('')
  const [nickname, setN] = useState('')
  const [email, setE] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // entrance: copy + patch on the left, form items on the right
  useEffect(() => {
    const root = rootRef.current
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      gsap.from('.login-patch', { opacity: 0, scale: 0.9, duration: 1.2, ease: 'power2.out' })
      gsap.from('.login-copy > *', { opacity: 0, y: 30, duration: 0.8, stagger: 0.1, delay: 0.25, ease: 'power2.out' })
      gsap.from('.login-item', { opacity: 0, y: 18, duration: 0.6, stagger: 0.06, delay: 0.1, ease: 'power2.out' })
    }, root)
    return () => ctx.revert()
  }, [])

  const target = next.startsWith('/') && !next.startsWith('/login') ? next : '/dashboard'
  const targetPath = target.split('?')[0]

  // sign-in with the route transition overlay: real checkpoints, finishes when the destination has rendered
  const signIn = async (u: string, p: string, continuing = false) => {
    if (continuing) transition.step(0.4, 'Signing in…')
    else transition.begin('Signing in…')
    await login(u, p)
    transition.step(0.65, 'Preparing your workspace…')
    router.prefetch(target)
    transition.step(0.85, 'Almost there…')
    transition.finishOn(targetPath)
    router.replace(target)
  }

  const doLogin = async (u = username, p = password) => {
    setBusy(true)
    setErr(null)
    try {
      await signIn(u, p)
    } catch (e) {
      transition.cancel()
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const doRegister = async () => {
    setBusy(true)
    setErr(null)
    transition.begin('Creating your account…')
    try {
      await api.auth.register({ username, password, nickname: nickname || undefined, email: email || undefined })
      await signIn(username, password, true)
    } catch (e) {
      transition.cancel()
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const switchTab = (t: 'login' | 'register') => {
    setTab(t)
    setErr(null)
  }

  return (
    <div ref={rootRef} className="mg-site">
      <div className="grid min-h-screen bg-cream lg:grid-cols-[1.15fr_1fr]">
        {/* ---------------------------------------------------------------- brand panel */}
        <div className="relative overflow-hidden bg-hero animate-gradient text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/myoguard/bg/dot-lattice.svg" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-70" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/myoguard/bg/particle-blob.png"
            alt=""
            aria-hidden
            className="absolute -left-[220px] -top-[120px] w-[520px] animate-breathing opacity-70 blur-sm"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/myoguard/bg/particle-blob.png"
            alt=""
            aria-hidden
            className="absolute bottom-[12%] right-[8%] hidden w-[110px] animate-blink blur-sm lg:block"
          />

          <div className="relative flex h-full min-h-[300px] flex-col p-8 lg:min-h-screen lg:p-12">
            <Link href="/" className="w-fit">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/myoguard-logo-white.svg" alt="MyoGuard" width={170} height={71} className="h-auto w-[140px] lg:w-[170px]" />
            </Link>

            {/* the patch, floating like the bubbles */}
            <div className="login-patch relative hidden flex-1 items-center justify-center lg:flex">
              <div className="pp-float w-[78%] max-w-[560px]">
                <ParticlePatch className="h-auto w-full" />
                <div className="mt-6 flex justify-between px-[6%] text-xs font-medium uppercase tracking-[0.2em] text-white/80">
                  <span>CH1 – CH6 · left</span>
                  <span>right · CH7 – CH12</span>
                </div>
              </div>
            </div>

            <div className="login-copy relative mt-10 max-w-[520px] lg:mt-0">
              <p className="text-md-1 font-normal text-white/85">Lumbar sEMG · 12-channel patch · MindSpore</p>
              <h1 className="mt-4 text-3xl font-light leading-tight lg:text-5xl">
                Welcome back.
              </h1>
              <p className="mt-4 text-md-2 font-normal text-white/85">
                Sign in to see how your lower back held up today — fatigue, risk and the breaks that helped.
              </p>
            </div>
          </div>
        </div>

        {/* ---------------------------------------------------------------- form panel */}
        <div className="flex flex-col px-6 py-10 sm:px-12 lg:px-16">
          <Link href="/" className="login-item group w-fit text-sm font-normal text-gray-dark transition-colors duration-300 hover:text-teal">
            <span className="inline-block transition-transform duration-300 group-hover:-translate-x-1">←</span> back to home
          </Link>

          <div className="flex flex-1 items-center">
            <div className="mx-auto w-full max-w-[420px] py-10">
              {/* tabs */}
              <div className="login-item flex gap-8" role="tablist">
                {(['login', 'register'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => switchTab(t)}
                    className={`relative pb-3 text-2xl font-medium transition-colors duration-300 ${
                      tab === t ? 'text-gray-dark' : 'text-gray-dark/40 hover:text-gray-dark/70'
                    }`}
                  >
                    {t === 'login' ? 'Sign in' : 'Create account'}
                    <span
                      aria-hidden
                      className={`absolute bottom-0 left-0 h-[3px] w-full origin-left bg-teal transition-transform duration-500 ${
                        tab === t ? 'scale-x-100' : 'scale-x-0'
                      }`}
                    />
                  </button>
                ))}
              </div>

              {expired && !err && (
                <div className="login-item mt-6 border-l-2 border-teal bg-white/60 px-4 py-3 text-sm text-gray-dark">
                  Your session has expired — please sign in again.
                </div>
              )}

              <form
                className="mt-8 space-y-7"
                onSubmit={(e) => {
                  e.preventDefault()
                  void (tab === 'login' ? doLogin() : doRegister())
                }}
              >
                <Field label="Username">
                  <input className={inputClass} value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" required />
                </Field>

                <Field label="Password" hint={tab === 'register' ? 'at least 6 characters' : undefined}>
                  <span className="flex items-center gap-2">
                    <input
                      className={inputClass}
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setP(e.target.value)}
                      autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                      minLength={tab === 'register' ? 6 : undefined}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((s) => !s)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="shrink-0 pb-1 text-gray-dark/50 transition-colors hover:text-teal"
                    >
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </span>
                </Field>

                {tab === 'login' && (
                  <div className="-mt-4 text-right">
                    <button type="button" onClick={() => setForgot((f) => !f)} className="text-xs text-gray-dark/60 transition-colors hover:text-teal">
                      Forgot password?
                    </button>
                    {forgot && (
                      <p className="mt-2 border-l-2 border-teal bg-white/60 px-4 py-3 text-left text-sm leading-relaxed text-gray-dark">
                        Ask an administrator to reset it. They will give you a one-time temporary password — sign in with it, then set a new
                        one under 健康档案 → 账号安全.
                      </p>
                    )}
                  </div>
                )}

                {/* register-only fields, height animated */}
                <div className={`grid transition-[grid-template-rows] duration-500 ease-out ${tab === 'register' ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                  <div className="overflow-hidden">
                    <div className="space-y-7 pt-1">
                      <Field label="Nickname" hint="optional">
                        <input className={inputClass} value={nickname} onChange={(e) => setN(e.target.value)} tabIndex={tab === 'register' ? 0 : -1} />
                      </Field>
                      <Field label="Email" hint="optional">
                        <input className={inputClass} type="email" value={email} onChange={(e) => setE(e.target.value)} tabIndex={tab === 'register' ? 0 : -1} />
                      </Field>
                    </div>
                  </div>
                </div>

                {err && (
                  <div role="alert" className="border-l-2 border-[#B8625C] bg-[#F5E6E3] px-4 py-3 text-sm text-[#8F4A45]">
                    {err}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="login-item group flex w-full items-center justify-center gap-3 rounded-full bg-teal px-6 py-3.5 text-base font-medium uppercase tracking-[0.1em] text-white transition-colors duration-300 hover:bg-[#3E9E96] disabled:cursor-wait disabled:opacity-70"
                >
                  {busy ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
                  ) : null}
                  {tab === 'login' ? 'Sign in' : 'Create account'}
                  {!busy && <span className="transition-transform duration-300 group-hover:translate-x-1">→</span>}
                </button>
              </form>

              {/* demo accounts */}
              {tab === 'login' && DEMO.length > 0 && (
                <div className="login-item mt-10">
                  <div className="flex items-center gap-4 text-xs font-medium uppercase tracking-[0.2em] text-gray-dark/60">
                    <span className="h-px flex-1 bg-gray-dark/20" />
                    or try a demo account
                    <span className="h-px flex-1 bg-gray-dark/20" />
                  </div>
                  <div className="mt-5 grid gap-3">
                    {DEMO.map((d) => (
                      <button
                        key={d.u}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setU(d.u)
                          setP(d.p)
                          void doLogin(d.u, d.p)
                        }}
                        className="group flex items-center gap-4 bg-gray px-4 py-3 text-left transition-colors duration-300 hover:bg-white disabled:cursor-wait"
                      >
                        <RoleIcon role={d.icon} />
                        <span className="flex-1">
                          <span className="block text-base font-medium text-gray-dark">{d.role}</span>
                          <span className="block text-xs text-gray-dark/60">{d.note}</span>
                        </span>
                        <span className="text-xs tabular-nums text-gray-dark/60">
                          {d.u} / {d.p}
                        </span>
                        <span className="text-teal transition-transform duration-300 group-hover:translate-x-1">→</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <p className="login-item text-xs font-normal leading-relaxed text-gray-dark/60">
            MyoGuard is a health-management and research prototype, not a medical device.
          </p>
        </div>
      </div>
    </div>
  )
}
