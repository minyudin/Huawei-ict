// `npm run dev`: Next.js dev server (hot reload) + rebuilds of the scoped landing stylesheet.
//
// site.css is compiled by the Tailwind CLI with tailwind.site.config.ts (see src/styles/site.src.css).
// The long-running `tailwindcss --watch` leaked memory until it hit the 4 GB heap limit, so instead this script
// watches the landing sources with fs.watch and runs a short one-shot CLI build per change (debounced, never
// overlapping). Next picks up the new site.css through hot reload. A failed CSS build is logged and does not
// stop the dev server.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const CSS_CMD = 'npx tailwindcss -c tailwind.site.config.ts -i src/styles/site.src.css -o src/styles/site.css --minify'
const WATCH = [
  { target: 'src/components/site', recursive: true, filter: (f) => /\.(tsx?|jsx?)$/.test(f) },
  { target: 'src/styles', recursive: false, filter: (f) => f === 'site.src.css' },
  { target: '.', recursive: false, filter: (f) => f === 'tailwind.site.config.ts' }
]

const log = (tag, msg) => process.stdout.write(msg.toString().replace(/^(?=.)/gm, `[${tag}] `))

// ---------------------------------------------------------------- site css: one-shot builds on change
let building = false
let pending = false
let timer = null

function buildCss(reason) {
  if (building) {
    pending = true
    return
  }
  building = true
  const t0 = Date.now()
  const p = spawn(CSS_CMD, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let err = ''
  p.stderr.on('data', (d) => (err += d))
  p.on('exit', (code) => {
    building = false
    if (code === 0) log('site-css', `rebuilt (${reason}) in ${Date.now() - t0} ms\n`)
    else log('site-css', `build FAILED (${reason}), exit ${code}\n${err}\n`)
    if (pending) {
      pending = false
      buildCss('queued change')
    }
  })
}

function schedule(reason) {
  clearTimeout(timer)
  timer = setTimeout(() => buildCss(reason), 150)
}

const watchers = WATCH.map(({ target, recursive, filter }) =>
  fs.watch(path.join(root, target), { recursive }, (_event, file) => {
    if (file && filter(path.basename(file))) schedule(path.join(target, file))
  })
)

// initial build, then start Next
const first = spawnSync(CSS_CMD, { shell: true, stdio: 'inherit' })
if (first.status !== 0) log('site-css', 'initial build failed — continuing with the existing site.css\n')

// ---------------------------------------------------------------- next dev
const next = spawn('npx next dev -p 3000', { shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
next.stdout.on('data', (d) => log('next', d))
next.stderr.on('data', (d) => log('next', d))
next.on('exit', (code) => {
  log('next', `exited (${code})\n`)
  shutdown(code ?? 0)
})

let closing = false
function shutdown(code) {
  if (closing) return
  closing = true
  for (const w of watchers) w.close()
  clearTimeout(timer)
  if (next.exitCode === null) {
    // kill the whole tree synchronously (shell -> npx -> next -> start-server) so port 3000 is released
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(next.pid), '/t', '/f'], { stdio: 'ignore' })
    else next.kill('SIGTERM')
  }
  process.exit(code)
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
