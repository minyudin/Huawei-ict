'use client'
// =============================================================================
// IntroPreloader — logo 开场 → 落位到页眉 logo → 奶油遮罩揭开导引页。
//
// 时间线（ms）：
//   0      奶油遮罩 + 居中 logo，部件按 intro.css 的节奏出场（约 2.6 s）
//   2300   onMount()：父组件此时才挂载导引页（Hero 的 GSAP 进场在 1 s 后开始，正好接在揭开时）
//   3300   测量页眉 logo 的位置，整个 stage 用 transform 飞过去（FLIP），彩色 → 白色 logo 交叉淡化，遮罩从下往上揭开
//   4500   onDone()：卸载自己，页眉 logo 原位显示
//
// 只在每个会话播一次（sessionStorage）；?intro=1 强制播，?intro=0 跳过；prefers-reduced-motion 时跳过。
// SVG 标记由 brand/video/logo-intro/build.py 生成（introLogo.ts），动画 class 在 intro.css。
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import { INTRO_LOGO_MARKUP, INTRO_LOGO_VIEWBOX } from './introLogo'
import './intro.css'

export const INTRO_SEEN_KEY = 'mg-intro-seen'
const T_MOUNT = 2300
const T_HANDOFF = 3300
const T_END = T_HANDOFF + 1200

/** 是否应播放开场：首次挂载后给出 true/false，SSR 阶段为 null。 */
export function useIntroWanted(): boolean | null {
  const [wanted, setWanted] = useState<boolean | null>(null)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('intro')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const seen = window.sessionStorage.getItem(INTRO_SEEN_KEY) === '1'
    setWanted(q === '1' || (q !== '0' && !seen && !reduce))
  }, [])
  return wanted
}

export default function IntroPreloader({ onMount, onDone }: { onMount: () => void; onDone: () => void }) {
  const stageRef = useRef<HTMLDivElement>(null)
  const logoRef = useRef<SVGSVGElement>(null)
  const [handoff, setHandoff] = useState(false)

  useEffect(() => {
    document.body.classList.add('mg-intro-running')
    const wave = logoRef.current?.querySelector<SVGPathElement>('.wave')
    if (wave) wave.style.setProperty('--len', wave.getTotalLength().toFixed(1))

    const t1 = window.setTimeout(onMount, T_MOUNT)
    const t2 = window.setTimeout(() => {
      const target = document.querySelector<HTMLImageElement>('.site header img[alt="MyoGuard"]')
      const stage = stageRef.current
      if (target && stage) {
        const a = stage.getBoundingClientRect()
        const b = target.getBoundingClientRect()
        stage.style.transform = `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width})`
      }
      setHandoff(true)
    }, T_HANDOFF)
    const t3 = window.setTimeout(() => {
      window.sessionStorage.setItem(INTRO_SEEN_KEY, '1')
      document.body.classList.remove('mg-intro-running')
      onDone()
    }, T_END)
    return () => {
      ;[t1, t2, t3].forEach(window.clearTimeout)
      document.body.classList.remove('mg-intro-running')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cls = handoff ? ' mg-handoff' : ''
  return (
    <>
      <div className={`mg-intro${cls}`} aria-hidden />
      <div className={`mg-intro-float${cls}`} role="status" aria-label="MyoGuard">
        <div ref={stageRef} className="mg-stage">
          <svg
            ref={logoRef}
            className="mg-logo mg-play"
            xmlns="http://www.w3.org/2000/svg"
            viewBox={INTRO_LOGO_VIEWBOX}
            dangerouslySetInnerHTML={{ __html: INTRO_LOGO_MARKUP }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="mg-white" src="/brand/myoguard-logo-white.svg" alt="" aria-hidden />
        </div>
      </div>
    </>
  )
}
