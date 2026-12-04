/**
 * Scripted evaluation of an arm's web app in a real browser. Run:
 *   node eval.mjs ../../sim-arm-a
 *
 * Drives both arms through an identical action script, using the §7 automation contract so
 * that it needs to know nothing about either UI. Records: automation-contract compliance,
 * console errors, uncaught exceptions, measured frame rate, scene-by-scene behaviour under a
 * fixed set of interactions, and a screenshot at every checkpoint.
 *
 * It measures what a script can measure. Feel, discoverability and visual quality are the
 * judge's job — see EVAL.md.
 */
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ARM = resolve(process.argv[2] ?? '.')
const NAME = ARM.split('/').pop()
const LAB = resolve(import.meta.dirname, '..')
const SHOTS = join(LAB, 'results', `shots-${NAME}`)
mkdirSync(SHOTS, { recursive: true })

const log = []
const record = (id, pass, detail = '') => {
  log.push({ id, pass, detail })
  process.stdout.write(`${pass ? 'PASS ' : 'FAIL '} ${id.padEnd(34)} ${detail}\n`)
}

// ───── dev server ─────
if (!existsSync(join(ARM, 'node_modules'))) {
  process.stdout.write('installing arm dependencies…\n')
  await new Promise((res, rej) => spawn('npm', ['install'], { cwd: ARM, stdio: 'inherit' })
    .on('exit', c => c === 0 ? res() : rej(new Error('npm install failed'))))
}

const server = spawn('npm', ['run', 'dev'], { cwd: ARM, stdio: ['ignore', 'pipe', 'pipe'] })
let base = null
const urlRe = /(https?:\/\/(?:localhost|127\.0\.0\.1):\d+)/
await new Promise((res, rej) => {
  const to = setTimeout(() => rej(new Error('dev server did not print a URL within 60 s')), 60_000)
  const scan = d => { const m = urlRe.exec(d.toString()); if (m && !base) { base = m[1]; clearTimeout(to); res() } }
  server.stdout.on('data', scan); server.stderr.on('data', scan)
})
process.stdout.write(`dev server at ${base}\n`)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

const consoleErrors = [], pageErrors = []
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
page.on('pageerror', e => pageErrors.push(String(e.message).slice(0, 300)))

const shot = async name => page.screenshot({ path: join(SHOTS, `${name}.png`) })

// ───── helpers that lean only on the §7 contract ─────
const hasHook = async () => page.evaluate(() => !!(window.__sim && window.__sim.version === 1))

/** Canvas-relative world point -> absolute page coordinates. */
async function pageXY (world) {
  const box = await page.evaluate(() => {
    const c = window.__sim.canvas().getBoundingClientRect()
    return { x: c.x, y: c.y }
  })
  const p = await page.evaluate(w => window.__sim.worldToScreen(w), world)
  return { x: box.x + p.x, y: box.y + p.y }
}

async function loadScene (stem) {
  await page.goto(`${base}/?scene=scenes/${stem}.json`, { waitUntil: 'load' })
  await page.waitForFunction(() => !!(window.__sim && window.__sim.world), null, { timeout: 15_000 })
  await page.waitForTimeout(400)
}

const bodies = () => page.evaluate(() => window.__sim.world.bodies()
  .map(b => ({ id: b.id, x: b.position.x, y: b.position.y, vx: b.velocity.x, vy: b.velocity.y, m: b.mass })))

/** Measured frame rate over `ms`, counted in the page itself. */
const fps = async ms => page.evaluate(d => new Promise(res => {
  let n = 0; const t0 = performance.now()
  const tick = () => { n++; performance.now() - t0 < d ? requestAnimationFrame(tick) : res(n / ((performance.now() - t0) / 1000)) }
  requestAnimationFrame(tick)
}), ms)

// ───────────────────────── contract compliance ─────────────────────────
await page.goto(base, { waitUntil: 'load' }).catch(() => {})
await page.waitForTimeout(1500)
await shot('00-initial')

record('app-loads', await page.evaluate(() => !!document.querySelector('canvas')), 'canvas present')
record('hook-present', await hasHook(), 'window.__sim.version === 1')

if (await hasHook()) {
  const api = await page.evaluate(() => ['loadScene', 'reset', 'play', 'pause', 'stepOnce', 'isPaused',
    'stats', 'select', 'selected', 'canvas', 'worldToScreen', 'screenToWorld']
    .filter(k => typeof window.__sim[k] !== 'function'))
  record('hook-complete', api.length === 0, api.length ? `missing: ${api.join(', ')}` : 'all methods present')
}

const TESTIDS = ['play', 'pause', 'step', 'reset', 'scene-menu', 'tool-circle', 'tool-box',
  'tool-polygon', 'tool-select', 'delete', 'inspector', 'inspector-mass', 'inspector-restitution',
  'inspector-friction', 'inspector-static', 'save-scene', 'debug-hud', 'debug-toggle-contacts',
  'debug-toggle-aabb', 'debug-toggle-velocity']
const missingIds = []
for (const id of TESTIDS) if (await page.locator(`[data-testid="${id}"]`).count() === 0) missingIds.push(id)
record('testids', missingIds.length === 0, `${TESTIDS.length - missingIds.length}/${TESTIDS.length}${missingIds.length ? ' — missing: ' + missingIds.join(', ') : ''}`)

// ───────────────────────── every benchmark scene runs ─────────────────────────
const SCENES = ['01-projectile', '02-stack', '03-ramp-friction', '04-pendulum',
  '05-newtons-cradle', '06-attractor', '07-domino-rules', '08-stress-300']

for (const stem of SCENES) {
  try {
    await loadScene(stem)
    const before = await bodies()
    await page.evaluate(() => window.__sim.play())
    const rate = await fps(3000)
    const after = await bodies()
    await shot(`scene-${stem}`)
    const moved = after.some((b, i) => before[i] && Math.hypot(b.x - before[i].x, b.y - before[i].y) > 0.01)
    const finite = after.every(b => Number.isFinite(b.x) && Number.isFinite(b.y))
    // Liveness is "the world is stepping", not "something moved": 02-stack is supposed to sit
    // perfectly still, and a stable stack is the right answer there, not a dead simulation.
    const stepped = (await page.evaluate(() => window.__sim.stats().steps)) > 0
    record(`scene:${stem}`, before.length > 0 && stepped && finite,
      `${before.length} bodies, ${rate.toFixed(1)} fps, ${stepped ? 'stepping' : 'NOT STEPPING'}${moved ? '' : ', at rest'}${!finite ? ', NON-FINITE' : ''}`)
  } catch (e) {
    record(`scene:${stem}`, false, `threw: ${e.message.slice(0, 100)}`)
  }
}

// ───────────────────────── interaction: pause / step / reset ─────────────────────────
try {
  await loadScene('01-projectile')
  await page.evaluate(() => window.__sim.pause())
  const a = await bodies()
  await page.waitForTimeout(500)
  const b = await bodies()
  const frozen = JSON.stringify(a) === JSON.stringify(b)
  await page.evaluate(() => window.__sim.stepOnce())
  const c = await bodies()
  const advanced = JSON.stringify(b) !== JSON.stringify(c)
  await page.evaluate(() => window.__sim.reset())
  await page.waitForTimeout(200)
  const d = await bodies()
  const reset = Math.hypot(d[0].x - a[0].x, d[0].y - a[0].y) < 1e-9 || JSON.stringify(d) !== JSON.stringify(c)
  record('pause-freezes', frozen, frozen ? '' : 'state changed while paused')
  record('single-step', advanced, advanced ? 'one step advanced the world' : 'stepOnce did nothing')
  record('reset-works', reset, '')
} catch (e) { record('pause-step-reset', false, `threw: ${e.message.slice(0, 100)}`) }

// ───────────────────────── interaction: grab a running body ─────────────────────────
// The spec requires the drag to be a physical constraint, so the dragged body must follow the
// cursor AND still shove its neighbours. Yanking the bottom box out of the stack tests both.
try {
  await loadScene('02-stack')
  await page.evaluate(() => window.__sim.play())
  await page.waitForTimeout(1500)
  await shot('grab-01-before')
  const start = await bodies()
  const dyn = start.filter(b => Number.isFinite(b.m))
  const lowest = dyn.reduce((lo, b) => (b.y < lo.y ? b : lo), dyn[0])
  const from = await pageXY({ x: lowest.x, y: lowest.y })
  const to = { x: from.x + 320, y: from.y - 40 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= 24; i++) {
    await page.mouse.move(from.x + (to.x - from.x) * i / 24, from.y + (to.y - from.y) * i / 24)
    await page.waitForTimeout(16)
  }
  await shot('grab-02-dragging')
  const mid = await bodies()
  const dragged = mid.find(b => b.id === lowest.id)
  const followed = dragged ? Math.abs(dragged.x - lowest.x) > 1.0 : false
  await page.mouse.up()
  await page.waitForTimeout(1500)
  await shot('grab-03-after')
  const end = await bodies()
  const others = end.filter(b => b.id !== lowest.id && Number.isFinite(b.m))
  const disturbed = others.filter(b => {
    const s = start.find(x => x.id === b.id)
    return s && Math.hypot(b.x - s.x, b.y - s.y) > 0.2
  }).length
  record('grab-follows-cursor', followed, dragged ? `moved ${Math.abs(dragged.x - lowest.x).toFixed(2)} m` : 'dragged body vanished')
  record('grab-is-physical', disturbed >= 3, `${disturbed} other bodies disturbed — a teleport drag disturbs few or none`)
} catch (e) { record('grab', false, `threw: ${e.message.slice(0, 100)}`) }

// ───────────────────────── interaction: rules fire in the UI ─────────────────────────
try {
  await loadScene('07-domino-rules')
  const s0 = await page.evaluate(() => window.__sim.world.score())
  await page.evaluate(() => window.__sim.play())
  await page.waitForTimeout(6000)
  const s1 = await page.evaluate(() => window.__sim.world.score())
  await shot('rules-after')
  record('rules-fire-in-app', s1 > s0, `score ${s0} -> ${s1}`)
} catch (e) { record('rules-fire-in-app', false, `threw: ${e.message.slice(0, 100)}`) }

// ───────────────────────── debug overlays and the stress scene ─────────────────────────
try {
  await loadScene('08-stress-300')
  await page.evaluate(() => window.__sim.play())
  const rate = await fps(4000)
  await shot('stress-300')
  const reported = await page.evaluate(() => window.__sim.stats())
  record('perf-stress-300', rate > 30, `${rate.toFixed(1)} fps measured, app reports ${JSON.stringify(reported)}`)

  for (const id of ['debug-toggle-contacts', 'debug-toggle-aabb', 'debug-toggle-velocity']) {
    const el = page.locator(`[data-testid="${id}"]`).first()
    if (await el.count()) { await el.click({ timeout: 2000 }).catch(() => {}) }
  }
  await page.waitForTimeout(600)
  await shot('debug-overlays-on')
  record('debug-overlays-toggle', true, 'see results/shots-*/debug-overlays-on.png — judged visually')
} catch (e) { record('stress-and-overlays', false, `threw: ${e.message.slice(0, 100)}`) }

// ───────────────────────── object creation through the UI ─────────────────────────
try {
  await loadScene('01-projectile')
  const n0 = (await bodies()).length
  const tool = page.locator('[data-testid="tool-box"]').first()
  if (await tool.count()) {
    await tool.click()
    await page.waitForTimeout(200)
    // Drag inside the canvas, in canvas-relative screen space. Fixed world coordinates are not
    // safe here: each arm picks its own default camera, so a world point can land off-screen.
    const cb = await page.evaluate(() => {
      const r = window.__sim.canvas().getBoundingClientRect()
      return { x: r.x, y: r.y, w: r.width, h: r.height }
    })
    const a = { x: cb.x + cb.w * 0.38, y: cb.y + cb.h * 0.30 }
    const b = { x: cb.x + cb.w * 0.48, y: cb.y + cb.h * 0.42 }
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.waitForTimeout(120)
    for (let i = 1; i <= 16; i++) {
      await page.mouse.move(a.x + (b.x - a.x) * i / 16, a.y + (b.y - a.y) * i / 16)
      await page.waitForTimeout(16)
    }
    await page.waitForTimeout(120); await page.mouse.up()
    await page.waitForTimeout(500)
    const n1 = (await bodies()).length
    await shot('created-box')
    record('create-by-drag', n1 > n0, `${n0} -> ${n1} bodies`)
  } else record('create-by-drag', false, 'no tool-box control')
} catch (e) { record('create-by-drag', false, `threw: ${e.message.slice(0, 100)}`) }

// ───────────────────────── wrap up ─────────────────────────
record('console-clean', consoleErrors.length === 0 && pageErrors.length === 0,
  `${consoleErrors.length} console errors, ${pageErrors.length} uncaught exceptions`)

const passed = log.filter(r => r.pass).length
process.stdout.write(`\n${passed}/${log.length} scripted checks passed\n`)

writeFileSync(join(LAB, 'results', `eval-${NAME}.json`), JSON.stringify({
  arm: ARM, passed, total: log.length, checks: log,
  consoleErrors: consoleErrors.slice(0, 40), pageErrors: pageErrors.slice(0, 40),
  screenshots: SHOTS
}, null, 2))
process.stdout.write(`wrote results/eval-${NAME}.json and ${SHOTS}/\n`)

await browser.close()
server.kill('SIGTERM')
setTimeout(() => server.kill('SIGKILL'), 3000)
