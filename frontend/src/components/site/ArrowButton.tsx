// =============================================================================
// ArrowButton — `btn--arrow` from the reference design.
// The leading arrow fades while two shifted clones slide in on hover (CSS only).
//
// Bug fix: the source built the clones' hover stroke as `group-hover:${stroke}`.
// Tailwind cannot see dynamically assembled class names, so that class was never
// generated and the two clone arrows stayed invisible. The variants below spell
// every class out in full.
// =============================================================================
import Link from 'next/link'

interface ArrowButtonProps {
  children: React.ReactNode
  href?: string
  /** 'light' for white text/border over the gradient, 'dark' for ink on cream */
  variant?: 'light' | 'dark'
  className?: string
  external?: boolean
}

const ARROW_PATH = 'M0.5 1.80385L9.5 7L0.499999 12.1962L0.5 1.80385Z'

const VARIANTS = {
  light: { border: 'border-white/[.35]', text: 'text-white', stroke: 'stroke-white', hoverStroke: 'group-hover:stroke-white' },
  dark: { border: 'border-gray-dark', text: 'text-gray-dark', stroke: 'stroke-gray-dark', hoverStroke: 'group-hover:stroke-gray-dark' }
} as const

function ArrowSvgs({ stroke, hoverStroke }: { stroke: string; hoverStroke: string }) {
  return (
    <div className="flex items-center justify-start">
      <svg
        className={`linear h-[14px] !w-[11px] ${stroke} transition-all delay-500 duration-1000 group-hover:opacity-30`}
        viewBox="0 0 11 14"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d={ARROW_PATH} />
      </svg>
      <svg
        className={`linear -ml-[10px] hidden h-[14px] !w-[11px] translate-x-[8px] transform opacity-0 transition-all duration-1000 group-hover:block ${hoverStroke} group-hover:opacity-60`}
        viewBox="0 0 11 14"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d={ARROW_PATH} />
      </svg>
      <svg
        className={`linear -ml-[10px] mr-[10px] hidden h-[14px] !w-[11px] translate-x-[16px] transform opacity-0 transition-all duration-1000 group-hover:block ${hoverStroke} group-hover:opacity-100`}
        viewBox="0 0 11 14"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d={ARROW_PATH} />
      </svg>
    </div>
  )
}

export default function ArrowButton({ children, href, variant = 'dark', className = '', external = false }: ArrowButtonProps) {
  const v = VARIANTS[variant]
  const buttonClass = `group px-4 py-2 text-center transition-all duration-500 ease-linear btn--arrow inline-flex w-fit items-center justify-center gap-2 border-[1px] ${v.border} ${v.text} ${className}`
  const inner = (
    <>
      {children}
      <ArrowSvgs stroke={v.stroke} hoverStroke={v.hoverStroke} />
    </>
  )

  if (href) {
    if (external || /^https?:/.test(href)) {
      return (
        <a className={buttonClass} href={href} target="_blank" rel="noopener noreferrer">
          {inner}
        </a>
      )
    }
    return (
      <Link className={buttonClass} href={href}>
        {inner}
      </Link>
    )
  }
  return (
    <button type="button" className={buttonClass}>
      {inner}
    </button>
  )
}
