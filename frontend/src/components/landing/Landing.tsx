'use client'
// =============================================================================
// Landing page — built from the reference site components (src/components/site),
// styles scoped to `.site` (src/styles/site.css, compiled from site.src.css).
//
//   header + hero       : site SiteHeader / Hero
//   ② technology stack  : site Partnerships slot -> Partnerships.tsx (ticker)
//   ③ functional centers: site Services slot -> Services.tsx (staircase carousel, GeoIcon animations)
//   ④ InfoMat paper     : site AntibodySeries slot -> Promo.tsx (figure collage + lightbox)
//   ⑤ how it works      : site News slot -> HowItWorks.tsx (body figure + processing flow)
//   ⑥ who it's for + FAQ: site Testimonials slot -> WhoItsFor.tsx
//   footer              : site SiteFooter -> SiteFooter.tsx (links, disclaimer, credits, legal bar)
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
import IntroPreloader, { useIntroWanted } from './IntroPreloader'
import { useState } from 'react'
import '@/styles/site.css'

export default function Landing() {
  // logo 开场（IntroPreloader）：播放时导引页延后到开场 2.3 s 才挂载，让 Hero 的进场动画接在遮罩揭开之时
  const intro = useIntroWanted()
  const [mounted, setMounted] = useState(false)
  const [introDone, setIntroDone] = useState(false)
  if (intro === null) return <div className="min-h-screen bg-cream" />
  const showPage = !intro || mounted
  return (
    <>
      {intro && !introDone && <IntroPreloader onMount={() => setMounted(true)} onDone={() => setIntroDone(true)} />}
      {showPage && <LandingPage />}
    </>
  )
}

function LandingPage() {
  return (
    <LenisProvider>
      <div className="bg-cream">
        <div className="site">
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
