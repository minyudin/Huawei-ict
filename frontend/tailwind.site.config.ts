import type { Config } from 'tailwindcss'
import defaultTheme from 'tailwindcss/defaultTheme'

// =============================================================================
// the reference site design tokens — copied from the reference design and compiled by
// src/styles/site.css (via @config) into a stylesheet that ONLY applies inside
// `.mg-site` (important selector). The landing hero/header can therefore use
// the reference's class names unchanged (text-5xl, container, bg-hero, animate-gradient…)
// without affecting the console UI, whose tokens differ.
//
// Differences from the source config (needed to scope it, values unchanged):
//   • important: '.mg-site', preflight off (the main stylesheet already ships it),
//     content limited to src/components/site.
//   • reference rebases the ROOT font-size (14px from md, 16px from 2xl). Rem values
//     are rewritten to calc(n * var(--mg-rem)); --mg-rem follows the same
//     breakpoints inside .mg-site only (see site.css).
//   • keyframes renamed mg-* (global names; ours already use gradient/breathing).
// =============================================================================
const remToVar = (v: string) => v.replace(/(-?\d*\.?\d+)rem/g, (_m, n: string) => `calc(${n} * var(--mg-rem))`)

function scale<T>(v: T): T {
  if (typeof v === 'string') return remToVar(v) as T
  if (Array.isArray(v)) return v.map((x) => scale(x)) as T
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, scale(x)])) as T
  }
  return v
}

const config: Config = {
  content: ['./src/components/site/**/*.{ts,tsx}'],
  important: '.mg-site',
  // `important` scopes utilities only; the container (components layer) is written out, scoped, in site.src.css
  // with the reference's values: centred, padding 25px / 60px from md, Tailwind screen max-widths.
  corePlugins: { preflight: false, container: false },
  theme: {
    spacing: scale({
      ...defaultTheme.spacing,
      big: '10rem', // 160px
      default: '8rem', // 128px
      small: '5rem' // 80px
    }),
    lineHeight: scale(defaultTheme.lineHeight),
    fontSize: scale({
      ...defaultTheme.fontSize,
      xs: ['0.75rem', { lineHeight: '1rem' }],
      sm: ['0.875rem', { lineHeight: '1.25rem' }],
      base: ['1rem', { lineHeight: '1.18rem' }],
      'md-1': ['1.125rem', { lineHeight: '1.3rem' }],
      'md-2': ['1.125rem', { lineHeight: '1.75rem' }],
      lg: ['1.5rem', { lineHeight: '1.75rem' }],
      xl: ['1.75rem', { lineHeight: '2.3rem' }],
      '2xl': ['2rem', { lineHeight: '2.3rem' }],
      '3xl': ['2.375rem', { lineHeight: '3rem' }],
      '4xl': ['3rem', { lineHeight: '4rem' }],
      '5xl': ['4rem', { lineHeight: '4.6rem' }]
    }),
    extend: {
      letterSpacing: {
        wider: '0.05em',
        eyebrow: '0.8px'
      },
      colors: {
        cream: '#f4f2eb',
        ink: '#141414',
        'ink-soft': '#3a3a3a',
        muted: '#6b6b6b',
        green: '#a6db50',
        teal: '#50b9af',
        'teal-soft': '#94d4c6',
        gray: '#ededE3',
        'gray-dark': '#666767',
        'blue-normal': '#1ABCFE'
      },
      fontFamily: {
        sans: ['var(--font-harmonyos-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['var(--font-harmonyos-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['var(--font-harmonyos-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif']
      },
      maxWidth: {
        site: '1600px'
      },
      backgroundImage: {
        hero: 'linear-gradient(to left top,#A6DB50,#93DD70,#85DD8C,#7FDCA3,#83D9B6,#82D5BA,#83D1BE,#85CDC0,#79C8BB,#6CC3B7,#5FBEB3,#50B9AF)',
        'gradient-top-bottom': 'linear-gradient(180deg,#F4F2EB 17.71%,#50B9AF)',
        gradient: 'linear-gradient(180deg,#50B9AF,#94D4C6)',
        'small-gradient': 'linear-gradient(180deg,#EDEDE300 53.6%,#50b9afcc)',
        gradientMenu: 'linear-gradient(180deg,rgb(80,185,175),rgba(148,212,198,.95))'
      },
      backgroundSize: {
        '300': '300% 300%'
      },
      keyframes: {
        'mg-gradient': {
          '0%, 100%': { backgroundSize: '100% 100%' },
          '50%': { backgroundSize: '150% 150%' }
        },
        'mg-blink': {
          '0%, 100%': { opacity: '0' },
          '50%': { opacity: '0.6' }
        },
        'mg-breathing': {
          '0%, 100%': { transform: 'scale(1) rotate(0deg) translateX(0) translateY(0)' },
          '25%, 75%': { transform: 'scale(1.1) rotate(10deg) translateX(8px) translateY(-8px)' },
          '50%': { transform: 'scale(1.18) rotate(0deg) translateX(0) translateY(-12px)' }
        },
        'mg-float': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-20px)' }
        },
        // MyoGuard: continuous ticker for the technology-stack row (track = list rendered twice -> -50% = one list)
        'mg-marquee': {
          from: { transform: 'translate3d(0, 0, 0)' },
          to: { transform: 'translate3d(-50%, 0, 0)' }
        }
      },
      animation: {
        gradient: 'mg-gradient 5s infinite',
        blink: 'mg-blink 10s infinite',
        breathing: 'mg-breathing 20s infinite',
        float: 'mg-float 6s ease-in-out infinite',
        // 27 logos (was 48s for 14): same scrolling speed with the longer list
        marquee: 'mg-marquee 92s linear infinite'
      },
      transitionProperty: {
        maxWidth: 'max-width',
        maxHeight: 'max-height',
        spacing: 'margin, padding',
        width: 'width'
      }
    }
  },
  plugins: [
    // the reference's height-based `small:` variant
    function ({ addVariant }: { addVariant: (name: string, def: string) => void }) {
      addVariant('small', '@media (max-height:700px) and (min-height:500px)')
    }
  ]
}

export default config
