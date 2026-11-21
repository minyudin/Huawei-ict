// =============================================================================
// Partnerships slot -> technology-stack ticker. Section markup from
// reference design:
//
//   <section class="pt-big pb-default"><section class="partnership">
//     <div class="title container text-gray-dark"> eyebrow (h3) + title (h2) </div>
//     <div class="mt-8"> logo row </div>
//
// MyoGuard changes:
//   • the logos are our technology stack (grey monochrome icon + name, like the reference's grey partner lockups);
//   • no scroll-triggered reveal: heading and logos are always visible;
//   • the row is a continuous ticker instead of the reference's step-by-step Swiper autoplay: the list is rendered
//     twice and the track slides left at constant speed (animate-marquee, -50% = one list), so it loops
//     seamlessly with no pauses; it cannot be dragged and does not stop on hover.
//   • item width follows the reference's Swiper layout from 1024px (5.1 logos per screen) as a minimum; a longer name
//     ("ECS · RDS · DCS", "HarmonyOS Sans") widens its slot and a fixed right gap keeps it clear of the next logo.
//     Smaller screens show ~1.8 per screen.
// =============================================================================
import { stack, type StackItem } from './stack'

function StackLogo({ item }: { item: StackItem }) {
  const [, , w, h] = item.viewBox.split(' ').map(Number)
  return (
    <div className="flex h-[150px] items-center gap-3 text-gray-dark lg:gap-4">
      <svg
        viewBox={item.viewBox}
        className="h-10 w-auto shrink-0 fill-current lg:h-12"
        style={{ aspectRatio: `${w} / ${h}` }}
        aria-hidden
      >
        <path d={item.path} fillRule={item.fillRule} />
      </svg>
      <span className="whitespace-nowrap text-xl font-medium tracking-normal lg:text-2xl">{item.label}</span>
    </div>
  )
}

export default function Partnerships() {
  const track = [...stack, ...stack]
  return (
    <section id="stack" className="pb-default pt-big">
      <section className="partnership">
        <div className="title container text-gray-dark">
          <div className="max-w-[665px]">
            <div>
              <h3 className="mb-2 text-md-1 font-normal lowercase 2xl:mb-4">we are built on</h3>
              <h2 className="text-2xl font-medium">Our Technology Stack</h2>
            </div>
          </div>
        </div>

        <div className="mt-8 select-none overflow-hidden" aria-label="Technology stack">
          <div className="flex w-max animate-marquee will-change-transform">
            {track.map((item, i) => (
              <div
                key={`${item.slug}-${i}`}
                aria-hidden={i >= stack.length}
                className="min-w-[56vw] shrink-0 pr-10 lg:min-w-[calc(100vw/5.1)] lg:pr-16"
              >
                <StackLogo item={item} />
              </div>
            ))}
          </div>
        </div>
      </section>
    </section>
  )
}
