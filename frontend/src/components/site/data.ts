// =============================================================================
// Landing header + hero content (English), in the shape of the reference's nav.ts /
// home.ts. Text comes from MyoGuard's existing landing copy.
// =============================================================================

export interface NavItem {
  label: string
  href: string
  /** current page: permanent underline (as on the reference site) */
  active?: boolean
  /** rendered as a capsule button instead of a text link */
  capsule?: boolean
}

export const mainNav: NavItem[] = [
  { label: 'Home', href: '/', active: true },
  { label: 'Research', href: '#paper' },
  { label: 'Platform', href: '#centers' },
  { label: 'Technology', href: '#stack' },
  { label: 'Login', href: '/login', capsule: true }
]

export interface HeroCard {
  eyebrow: string
  title: string
  href: string
}

export const hero = {
  eyebrow: 'Huawei ICT Innovation · Lumbar sEMG · MindSpore',
  title: 'Lumbar fatigue comes before pain',
  cta: { label: 'know more', href: '#stack' },
  cards: [
    {
      eyebrow: 'latest research',
      title: 'InfoMat 2025: flexible EMG sensor with in situ gelation hydrogel',
      href: '#paper'
    },
    {
      eyebrow: 'live demo',
      title: 'Watch a 4000-second sitting session unfold in minutes',
      href: '/login'
    }
  ] as HeroCard[]
}
