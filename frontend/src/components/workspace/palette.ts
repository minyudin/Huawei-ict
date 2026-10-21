// Workspace colour scales — the single source for Tailwind tokens (tailwind.config.ts) and SVG / canvas drawing.
export const G = {
  50: '#FBFAF7',
  100: '#F5F3EE',
  150: '#F0EEE7',
  200: '#ECE9E1',
  250: '#E8E4DB',
  300: '#DEDAD0',
  400: '#A8A49B',
  500: '#6A675F',
  600: '#4F4D48',
  900: '#141414'
} as const

export const TEAL = {
  50: '#F3FAF8',
  100: '#EAF6F3',
  150: '#E3F1EE',
  200: '#CFEBE5',
  300: '#BFE3DA',
  400: '#94D4C6',
  DEFAULT: '#50B9AF',
  600: '#3E9E96',
  700: '#29716B',
  800: '#1D4E4A'
} as const

export const RISK = { 50: '#F7EEEB', 100: '#F3DDDA', 200: '#E3B8B2', DEFAULT: '#B8625C', ink: '#9E4A44' } as const
export const ERR = { soft: '#F6E7DF', DEFAULT: '#A34B24' } as const
export const WARN = { DEFAULT: '#f5b841', ink: '#B08A2E' } as const

/** Flat names for inline SVG / canvas colours. */
export const C = {
  ink: G[900],
  ink2: G[600],
  ink3: G[500],
  ink4: G[400],
  white: '#FFFFFF',
  g50: G[50],
  g100: G[100],
  g150: G[150],
  g200: G[200],
  g250: G[250],
  g300: G[300],
  teal: TEAL.DEFAULT,
  teal50: TEAL[50],
  teal100: TEAL[100],
  teal150: TEAL[150],
  teal200: TEAL[200],
  teal300: TEAL[300],
  teal400: TEAL[400],
  teal600: TEAL[600],
  teal700: TEAL[700],
  teal800: TEAL[800],
  lime: '#A6DB50',
  risk: RISK.DEFAULT,
  riskInk: RISK.ink,
  risk50: RISK[50],
  risk100: RISK[100],
  risk200: RISK[200],
  err: ERR.DEFAULT,
  warnInk: WARN.ink
} as const
