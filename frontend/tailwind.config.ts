import type { Config } from 'tailwindcss'
import { G, TEAL, RISK, ERR, WARN } from './src/components/workspace/palette'

// Design tokens: palette & type borrowed from the reference design (cream /
// lime #a6db50 / teal #50b9af, HarmonyOS Sans SC), extended with a dark "scientific
// console" surface scale for the business centers.
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: { DEFAULT: '24px', md: '60px' } },
    extend: {
      colors: {
        cream: '#f4f2eb',
        // text tiers: ink (primary) / ink-2 (secondary) / ink-3 (muted, still >= 4.5:1 on cream) / ink-4 (decoration & disabled only)
        ink: { DEFAULT: '#141414', soft: '#3a3a3a', 2: G[600], 3: G[500], 4: G[400] },
        g: G,
        lime: '#a6db50',
        teal: TEAL,
        'teal-soft': '#94d4c6',
        sand: '#ededE3',
        warn: WARN,
        danger: '#ff5c6c',
        sky: '#6aa9ff',
        // dark console surfaces
        void: '#05090a',
        panel: '#0b1214',
        'panel-2': '#101a1d',
        'panel-3': '#16252a',
        line: 'rgba(255,255,255,0.08)',
        // the one hairline used for every divider in the workspace
        rule: '#E8E4DB',
        // workspace semantic colours: risk data stays coral; errors / destructive actions are a distinct clay orange
        risk: RISK,
        err: ERR,
        dim: '#7d8b90',
        soft: '#b9c6c9'
      },
      fontFamily: {
        sans: ['HarmonyOS Sans SC', 'PingFang SC', 'Microsoft YaHei', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'ui-monospace', 'monospace']
      },
      backgroundImage: {
        hero: 'linear-gradient(to left top,#A6DB50,#93DD70,#85DD8C,#7FDCA3,#83D9B6,#82D5BA,#83D1BE,#85CDC0,#79C8BB,#6CC3B7,#5FBEB3,#50B9AF)',
        'gradient-top-bottom': 'linear-gradient(180deg,#F4F2EB 17.71%,#50B9AF)',
        grid: 'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)'
      },
      backgroundSize: { grid: '32px 32px', '300': '300% 300%' },
      boxShadow: {
        glow: '0 0 0 1px rgba(166,219,80,.25), 0 0 24px rgba(166,219,80,.15)',
        panel: '0 1px 0 rgba(255,255,255,0.04) inset, 0 20px 40px -24px rgba(0,0,0,.6)'
      },
      keyframes: {
        gradient: { '0%, 100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
        breathing: {
          '0%, 100%': { transform: 'scale(1) rotate(0deg)' },
          '50%': { transform: 'scale(1.15) rotate(8deg) translateY(-12px)' }
        },
        pulseDot: { '0%,100%': { opacity: '1' }, '50%': { opacity: '.35' } },
        scan: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(100%)' } }
      },
      animation: {
        gradient: 'gradient 8s ease infinite',
        breathing: 'breathing 18s ease-in-out infinite',
        'pulse-dot': 'pulseDot 1.6s ease-in-out infinite',
        scan: 'scan 3s linear infinite'
      }
    }
  },
  plugins: []
}

export default config
