// =============================================================================
// Functional Centers (reference "Services & Technologies" slot): the twelve MyoGuard centers, in the shape of
// the reference's home.ts `services` (label lowercase, optional "new -" tag). Display only — the cards do not link
// into the platform.
// =============================================================================
import type { GeoIconName } from './GeoIcon'

export interface Center {
  id: string
  label: string
  icon: GeoIconName
  isNew?: boolean
}

export const centersHeading = { eyebrow: 'our platform', title: 'Functional Centers' }

export const centersIntro =
  'From real-time sEMG monitoring to research and model management — twelve centers, one closed loop.'

export const centers: Center[] = [
  { id: '01', label: 'real-time monitoring', icon: 'monitor', isNew: true },
  { id: '02', label: 'signal quality', icon: 'quality' },
  { id: '03', label: 'ai analysis', icon: 'analysis' },
  { id: '04', label: 'personal baseline', icon: 'baseline' },
  { id: '05', label: 'fatigue timeline', icon: 'timeline' },
  { id: '06', label: 'risk alerts', icon: 'risk' },
  { id: '07', label: 'intervention', icon: 'intervention' },
  { id: '08', label: 'history reports', icon: 'history' },
  { id: '09', label: 'experiment replay', icon: 'replay' },
  { id: '10', label: 'research center', icon: 'research' },
  { id: '11', label: 'model management', icon: 'models' },
  { id: '12', label: 'knowledge assistant', icon: 'knowledge', isNew: true }
]
