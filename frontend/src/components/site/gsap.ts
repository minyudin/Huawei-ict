// =============================================================================
// Central GSAP setup. Registers
// ScrollTrigger once, client-side only.
// =============================================================================
'use client'

import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger)
}

export { gsap, ScrollTrigger }
