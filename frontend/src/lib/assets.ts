'use client'
// Workspace artwork is decoded once per tab and kept referenced, so returning to a page paints it from memory
// instead of fetching and decoding it again (no pop-in after the first visit).
export const ARTWORK = [
  '/myoguard/body-back-calm.webp',
  '/myoguard/body-back.webp',
  '/myoguard/lumbar-spine.webp',
  '/myoguard/patch-array.webp',
  '/myoguard/muscle-fiber.webp',
  '/myoguard/seated-calm.webp',
  '/myoguard/seated.webp',
  '/myoguard/stretch.webp',
  '/myoguard/stretch-calm.webp',
  '/myoguard/pose-upright.webp',
  '/myoguard/pose-slouch.webp',
  '/myoguard/pose-slump.webp',
  '/myoguard/pose-stand.webp',
  '/myoguard/act-walk.webp',
  '/myoguard/act-sidebend.webp',
  '/myoguard/act-extension.webp',
  '/paper/fes-patch-forearm.webp'
]

const held = new Map<string, HTMLImageElement>()

export function warmArtwork() {
  ARTWORK.forEach((src) => {
    if (held.has(src)) return
    const img = new Image()
    img.decoding = 'async'
    img.src = src
    held.set(src, img)
    void img.decode().catch(() => held.delete(src))
  })
}

/** the decoded image for `src`, warming it first if needed */
export function artwork(src: string): HTMLImageElement {
  if (!held.has(src)) warmArtwork()
  return held.get(src) ?? Object.assign(new Image(), { src })
}
