// =============================================================================
// SiteFooter — starts from the reference design (footer.bg-gray.text-gray-dark, top block
// over a gradient rule, link columns, legal bar) and is deliberately made MyoGuard's own:
//
//   • top: logo + tagline + "try the live demo" over the teal → lime gradient rule (reference had a newsletter field);
//   • split body instead of the reference's evenly spread columns: on the left a large brand statement and the medical
//     disclaimer as a notice card (teal edge + info icon); on the right three compact link columns —
//       Explore   numbered 01–05, matching the page sections
//       Platform  sign-in and console pages, with an arrow that moves on hover
//       Resources external (new tab), marked ↗
//     hover: the label turns teal and a hairline grows underneath (reference slid the label right);
//   • legal bar on the site gradient (reference used #1ABCFE): competition line and back to top on the left, © on the
//     right. (Asset credits: the InfoMat figures are credited in Promo.tsx; the MIT notice of the body figure lives
//     in bodyBack.ts / brand/body; Simple Icons are CC0.)
//   • closing with an oversized, very light "MyoGuard" wordmark cropped by the footer edge.
// =============================================================================
'use client'

import Link from 'next/link'
import ArrowButton from './ArrowButton'

type LinkKind = 'anchor' | 'page' | 'external'

interface FooterLinkItem {
  label: string
  href: string
  kind: LinkKind
}

const COLUMNS: { title: string; links: FooterLinkItem[] }[] = [
  {
    title: 'Explore',
    links: [
      { label: 'Technology', href: '#stack', kind: 'anchor' },
      { label: 'Platform', href: '#centers', kind: 'anchor' },
      { label: 'Research', href: '#paper', kind: 'anchor' },
      { label: 'How it works', href: '#how', kind: 'anchor' },
      { label: 'FAQ', href: '#faq', kind: 'anchor' }
    ]
  },
  {
    title: 'Platform',
    links: [
      { label: 'Sign in', href: '/login', kind: 'page' },
      { label: 'Dashboard', href: '/dashboard', kind: 'page' },
      { label: 'Sessions', href: '/history', kind: 'page' },
      { label: 'Research center', href: '/research', kind: 'page' }
    ]
  },
  {
    title: 'Resources',
    links: [
      { label: 'InfoMat 2025 paper', href: 'https://doi.org/10.1002/inf2.70066', kind: 'external' },
      { label: 'MindSpore', href: 'https://www.mindspore.cn/', kind: 'external' },
      { label: 'Huawei Cloud', href: 'https://www.huaweicloud.com/', kind: 'external' }
    ]
  }
]

const DISCLAIMER =
  'MyoGuard is a health-management and research prototype, not a medical device. It estimates lumbar muscle fatigue and suggests breaks; it does not diagnose or treat any disease.'

const GRADIENT_RULE = 'bg-gradient-to-r from-[#50B9AF] to-[#A6DB50]'

function FooterLink({ item, index }: { item: FooterLinkItem; index: number }) {
  const label = (
    <span className="relative">
      {item.label}
      {/* hairline that grows under the label on hover */}
      <span className="absolute -bottom-1 left-0 h-px w-full origin-left scale-x-0 bg-teal transition-transform duration-500 ease-out group-hover:scale-x-100" />
    </span>
  )
  const content = (
    <span className="flex items-baseline gap-3">
      {item.kind === 'anchor' && (
        <span className="w-6 shrink-0 text-xs font-medium tabular-nums text-teal">{String(index + 1).padStart(2, '0')}</span>
      )}
      {label}
      {item.kind === 'page' && (
        <span aria-hidden className="text-teal transition-transform duration-500 group-hover:translate-x-1">
          →
        </span>
      )}
      {item.kind === 'external' && (
        <span aria-hidden className="text-xs text-teal">
          ↗
        </span>
      )}
    </span>
  )
  const className = 'group w-fit text-base font-normal text-gray-dark transition-colors duration-300 hover:text-teal lg:text-md-1'
  if (item.kind === 'external') {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" className={className}>
        {content}
      </a>
    )
  }
  if (item.kind === 'anchor') {
    return (
      <a href={item.href} className={className}>
        {content}
      </a>
    )
  }
  return (
    <Link href={item.href} className={className}>
      {content}
    </Link>
  )
}

export default function SiteFooter() {
  return (
    <footer className="w-full overflow-hidden bg-gray text-gray-dark">
      <div className="container pt-default 2xl:pt-small">
        {/* Top block over the gradient rule */}
        <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/myoguard-logo-color.svg" alt="MyoGuard" width={200} height={84} className="h-auto w-[200px]" />
            <span className="text-md-1 font-normal">Lumbar fatigue intelligence — sense it before it hurts.</span>
          </div>
          <ArrowButton href="/login" variant="dark">
            try the live demo
          </ArrowButton>
        </div>
        <div className={`mt-8 h-[2px] w-full ${GRADIENT_RULE}`} />

        {/* Split body: statement + notice on the left, compact link columns on the right */}
        <div className="mt-16 grid gap-14 lg:grid-cols-[5fr_7fr] lg:gap-20">
          <div>
            <p className="text-3xl font-light leading-tight text-gray-dark lg:text-4xl">
              Sit less.
              <br />
              <span className="text-teal">Notice fatigue sooner.</span>
            </p>
            <div className="mt-10 flex max-w-[460px] gap-4 border-l-2 border-teal bg-white/60 px-5 py-4">
              <span
                aria-hidden
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-teal text-[11px] font-medium leading-none text-teal"
              >
                i
              </span>
              <p className="text-sm font-normal leading-relaxed">{DISCLAIMER}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-3">
            {COLUMNS.map((col) => (
              <div key={col.title}>
                <span className="text-xs font-medium uppercase tracking-[0.2em] text-gray-dark/60">{col.title}</span>
                <div className="mt-5 flex flex-col gap-4">
                  {col.links.map((l, i) => (
                    <FooterLink key={l.href} item={l} index={i} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Legal bar on the site gradient */}
        <div className="relative mt-20">
          <div className={`absolute left-1/2 top-0 h-[3px] w-screen -translate-x-1/2 ${GRADIENT_RULE}`} />
          <div className="flex flex-col gap-4 pt-8 text-sm font-normal sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <span>Huawei ICT Innovation Competition</span>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="w-fit transition-colors duration-500 hover:text-teal"
              >
                Back to top ↑
              </button>
            </div>
            <span>© 2026 MYOGUARD</span>
          </div>
        </div>
      </div>

      {/* oversized wordmark, cropped by the footer edge */}
      <div
        aria-hidden
        className="pointer-events-none mt-12 select-none whitespace-nowrap text-center text-[17vw] font-medium leading-[0.78] tracking-[-0.04em] text-teal/10"
        style={{ marginBottom: '-0.06em' }}
      >
        MyoGuard
      </div>
    </footer>
  )
}
