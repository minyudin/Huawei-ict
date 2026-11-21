'use client'
// =============================================================================
// Landing page — built from the site components (src/components/site),
// styles scoped to `.mg-site` (src/styles/site.css, compiled from site.src.css).
//
//   header + hero       : SiteHeader / Hero
//   ② technology stack  : Partnerships.tsx (ticker)
//   ③ functional centers: Services.tsx (staircase carousel, GeoIcon animations)
//   ④ InfoMat paper     : Promo.tsx (figure collage + lightbox)
//   ⑤ how it works      : HowItWorks.tsx (body figure + processing flow)
//   ⑥ who it's for + FAQ: WhoItsFor.tsx
//   footer              : SiteFooter.tsx (links, disclaimer, credits, legal bar)
// =============================================================================
import LenisProvider from '@/components/site/LenisProvider'
import SiteHeader from '@/components/site/SiteHeader'
import Hero from '@/components/site/Hero'
import Partnerships from '@/components/site/Partnerships'
import Services from '@/components/site/Services'
import Promo from '@/components/site/Promo'
import HowItWorks from '@/components/site/HowItWorks'
import WhoItsFor from '@/components/site/WhoItsFor'
import SiteFooter from '@/components/site/SiteFooter'
import '@/styles/harmonyos.css'
import '@/styles/site.css'

export default function Landing() {
  return (
    <LenisProvider>
      <div className="bg-cream">
        <div className="mg-site">
          <SiteHeader />
          <main>
            <Hero />
            <Partnerships />
            <Services />
            <Promo />
            <HowItWorks />
            <WhoItsFor />
          </main>
          <SiteFooter />
        </div>
      </div>
    </LenisProvider>
  )
}
