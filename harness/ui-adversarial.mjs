/**
 * Adversarial probes against the UI layer. Run:  node ui-adversarial.mjs <arm>
 *
 * The scripted eval checks that the happy path works. Both blind judges found that the defects
 * cluster in the presentation layer, so this probes it directly: lying read-outs, dangling
 * selection, keyboard handling while typing, energy injection through the mouse joint, malformed
 * scene input, and state consistency across reset/load.
 *
 * It uses only the SPEC §7 contract — the testids and `window.__sim` — so it knows nothing about
 * either UI's design. A feature that is simply absent is reported as ABSENT, not as a failure.
 */
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { resolve, join } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'

const ARM = resolve(process.argv[2])
const NAME = ARM.split('/').pop()
const PORT = process.argv[3] ?? '5473'
const LAB = resolve(import.meta.dirname, '..')
const SHOTS = join(LAB, 'results', `ui-shots-${NAME}`)
mkdirSync(SHOTS, { recursive: true })

const out = []
const say = (id, verdict, note) => { out.push({ id, verdict, note }); console.log(`${verdict.padEnd(6)} ${id.padEnd(28)} ${note}`) }

const server = spawn('npm', ['run', 'dev', '--', '--port', PORT], { cwd: ARM, stdio: ['ignore', 'pipe', 'pipe'] })
const base = await new Promise((res, rej) => {
  const to = setTimeout(() => rej(new Error('no dev server URL in 60 s')), 60_000)
  const scan = d => { const m = /(https?:\/\/(?:localhost|127\.0\.0\.1):\d+)/.exec(d.toString()); if (m) { clearTimeout(to); res(m[1]) } }
  server.stdout.on('data', scan); server.stderr.on('data', scan)
})

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = [], warnings = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); if (m.type() === 'warning') warnings.push(m.text().slice(0, 200)) })
page.on('pageerror', e => errors.push('UNCAUGHT: ' + String(e.message).slice(0, 200)))

const load = async stem => {
  await page.goto(`${base}/?scene=scenes/${stem}.json`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__sim?.world, null, { timeout: 15_000 })
  await page.waitForTimeout(400)
}
const has = async id => (await page.locator(`[data-testid="${id}"]`).count()) > 0
const click = async id => { const l = page.locator(`[data-testid="${id}"]`).first(); if (await l.count()) { await l.click({ timeout: 3000 }).catch(() => {}); return true } return false }
const bodies = () => page.evaluate(() => window.__sim.world.bodies().map(b => ({ id: b.id, x: b.position.x, y: b.position.y, a: b.angle, vx: b.velocity.x, vy: b.velocity.y, m: b.mass, asleep: b.asleep })))
const canvasBox = () => page.evaluate(() => { const r = window.__sim.canvas().getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
const pageXY = async wp => { const cb = await canvasBox(); const p = await page.evaluate(v => window.__sim.worldToScreen(v), wp); return { x: cb.x + p.x, y: cb.y + p.y } }
// innerText misses <input> values, and both apps put their read-outs in inputs — which is
// precisely where the unnormalised angle lives. Pair each input with its nearest preceding label.
const inspectorText = () => page.evaluate(() => {
  const root = document.querySelector('[data-testid="inspector"]') ?? document.body
  const parts = [root.innerText ?? '']
  for (const el of root.querySelectorAll('input, select')) {
    if (el.type === 'checkbox' || el.type === 'radio') continue
    const label = el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.name ||
      el.closest('label')?.innerText || el.previousElementSibling?.textContent || ''
    parts.push(`${String(label).trim()} = ${el.value}`)
  }
  return parts.join('\n')
})

// ───────────────────── 1. does the inspector tell the truth about sleep? ─────────────────────
await load('02-stack')
await page.evaluate(() => window.__sim.play())
await page.waitForTimeout(6000)
{
  const bs = await bodies()
  const dyn = bs.filter(b => Number.isFinite(b.m))
  const sleeper = dyn.find(b => b.asleep)
  const stat = bs.find(b => !Number.isFinite(b.m))
  if (!sleeper) say('inspector-sleep', 'SKIP', 'no body was asleep to check against')
  else {
    await page.evaluate(id => window.__sim.select(id), sleeper.id)
    await page.waitForTimeout(300)
    const t = (await inspectorText()).toLowerCase()
    await page.screenshot({ path: join(SHOTS, '01-inspector-asleep.png') })
    const saysAsleep = /asleep|sleeping|\bsleep\b[^a-z]*(yes|true|✓)/.test(t)
    const saysStatic = /\bstatic\b/.test(t) && !/static\s*(:|\s)*\s*(no|false|—|-)/.test(t)
    if (saysAsleep) say('inspector-sleep', 'ok', 'a sleeping body is reported as asleep')
    else if (/\bsleep/.test(t)) say('inspector-sleep', 'BAD', `a sleeping body is NOT reported asleep; inspector sleep text: "${(t.match(/sleep[^\n]*/) ?? [''])[0].slice(0, 60)}"`)
    else say('inspector-sleep', 'ABSENT', 'no sleep row in the inspector')
    // and the converse: a static body must not be described as a sleeping dynamic one
    if (stat) {
      await page.evaluate(id => window.__sim.select(id), stat.id)
      await page.waitForTimeout(250)
      const ts = (await inspectorText()).toLowerCase()
      const row = (ts.match(/sleep[^\n]*/) ?? [''])[0]
      say('inspector-sleep-static', /sleep/.test(ts) ? (/awake/.test(row) ? 'BAD' : 'ok') : 'ABSENT',
        /sleep/.test(ts) ? `static body's sleep row reads: "${row.slice(0, 50)}"` : 'no sleep row')
    }
  }
}

// ───────────────────── 3. does the mass field lie? ─────────────────────
await load('02-stack')
{
  const dyn = (await bodies()).find(b => Number.isFinite(b.m))
  await page.evaluate(id => window.__sim.select(id), dyn.id)
  await page.waitForTimeout(300)
  const field = page.locator('[data-testid="inspector-mass"]').first()
  if (!(await field.count())) say('mass-field-lies', 'ABSENT', 'no inspector-mass field')
  else {
    const before = (await bodies()).find(b => b.id === dyn.id).m
    await field.fill('0').catch(() => {})
    await field.press('Enter').catch(() => {})
    await page.waitForTimeout(400)
    const after = (await bodies()).find(b => b.id === dyn.id).m
    const shown = await field.inputValue().catch(() => '?')
    await page.screenshot({ path: join(SHOTS, '03-mass-zero.png') })
    if (after === 0 || !Number.isFinite(after) || after < 0) say('mass-field-lies', 'BAD', `mass actually became ${after}`)
    else if (String(shown).trim() === '0') say('mass-field-lies', 'BAD', `field displays "0" but mass is still ${after} — the read-out contradicts the model`)
    else say('mass-field-lies', 'ok', `rejected; field shows "${shown}", mass ${after}`)
  }
}

// ───────────────────── 4. do keyboard shortcuts fire while typing in a field? ─────────────────────
{
  const dyn = (await bodies()).find(b => Number.isFinite(b.m))
  await page.evaluate(id => window.__sim.select(id), dyn.id)
  await page.waitForTimeout(250)
  const field = page.locator('[data-testid="inspector-friction"]').first()
  if (!(await field.count())) say('shortcut-while-typing', 'ABSENT', 'no inspector-friction field')
  else {
    await field.click().catch(() => {})
    const stepsBefore = await page.evaluate(() => window.__sim.stats().steps)
    const nBefore = (await bodies()).length
    // characters that are plausible hotkeys: r (reset), space (play/pause), delete
    await page.keyboard.type('0.5')
    await page.keyboard.press('Space')
    await page.keyboard.type('r')
    await page.waitForTimeout(500)
    const stepsAfter = await page.evaluate(() => window.__sim.stats().steps)
    const nAfter = (await bodies()).length
    const typed = await field.inputValue().catch(() => '')
    await page.screenshot({ path: join(SHOTS, '04-typing.png') })
    if (nAfter !== nBefore) say('shortcut-while-typing', 'BAD', `typing in a number field changed the body count ${nBefore} -> ${nAfter}`)
    else if (stepsAfter < stepsBefore) say('shortcut-while-typing', 'BAD', `typing in a number field reset the simulation (steps ${stepsBefore} -> ${stepsAfter})`)
    else say('shortcut-while-typing', 'ok', `field kept "${typed}", no shortcut fired`)
  }
}

// ───────────────────── 5. dangling selection after delete and after reset ─────────────────────
await load('02-stack')
{
  const dyn = (await bodies()).find(b => Number.isFinite(b.m))
  await page.evaluate(id => window.__sim.select(id), dyn.id)
  await page.waitForTimeout(200)
  await click('delete')
  await page.waitForTimeout(400)
  const sel = await page.evaluate(() => window.__sim.selected())
  const stillThere = (await bodies()).some(b => b.id === dyn.id)
  say('selection-after-delete', stillThere ? 'SKIP' : (sel === null || sel === undefined ? 'ok' : 'BAD'),
    stillThere ? 'delete did not remove the body' : `selected() = ${JSON.stringify(sel)} after deleting that body`)

  await load('02-stack')
  const d2 = (await bodies()).find(b => Number.isFinite(b.m))
  await page.evaluate(id => window.__sim.select(id), d2.id)
  await click('reset')
  await page.waitForTimeout(500)
  const sel2 = await page.evaluate(() => window.__sim.selected())
  const exists = sel2 ? (await bodies()).some(b => b.id === sel2) : true
  say('selection-after-reset', exists ? 'ok' : 'BAD', exists ? `selection ${JSON.stringify(sel2)} is valid` : `selected() = "${sel2}" but no such body exists after reset`)
}

// ───────────────────── 6. how much energy can the mouse grab inject? ─────────────────────
await load('02-stack')
await page.evaluate(() => window.__sim.play())
await page.waitForTimeout(1200)
{
  const dyn = (await bodies()).filter(b => Number.isFinite(b.m))
  const target = dyn.reduce((lo, b) => (b.y < lo.y ? b : lo), dyn[0])
  const from = await pageXY({ x: target.x, y: target.y })
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  let peak = 0
  const cb = await canvasBox()
  for (let i = 0; i < 60; i++) {                       // violent high-frequency shake
    const dx = (i % 2 ? 1 : -1) * cb.w * 0.33
    await page.mouse.move(from.x + dx, from.y + (i % 3 - 1) * 120)
    const b = (await bodies()).find(x => x.id === target.id)
    if (b) peak = Math.max(peak, Math.hypot(b.vx, b.vy))
  }
  await page.mouse.up()
  await page.waitForTimeout(2500)
  await page.screenshot({ path: join(SHOTS, '05-after-shake.png') })
  const after = await bodies()
  const lost = after.filter(b => Number.isFinite(b.m) && (Math.abs(b.x) > 200 || b.y < -100)).length
  const nonFinite = after.some(b => !Number.isFinite(b.x) || !Number.isFinite(b.y))
  say('grab-energy-injection', nonFinite ? 'BAD' : (peak > 60 || lost ? 'WARN' : 'ok'),
    `peak speed ${peak.toFixed(1)} m/s during shake, ${lost} bodies flung out of the world` + (nonFinite ? ', NON-FINITE' : ''))
  say('lost-body-recovery', lost === 0 ? 'ok' : 'WARN',
    lost === 0 ? 'nothing left the world' : `${lost} bodies are unreachable with no cull and no indicator`)

  // Load a scene containing an already-spinning body through the app's own documented load path,
  // so the UI registers it properly, then let it accumulate turns and read the inspector.
  await page.evaluate(() => window.__sim.loadScene({
    version: 1, name: 'spin',
    world: { gravity: { x: 0, y: 0 }, fixedTimeStep: 1 / 60, seed: 0 },
    materials: {}, fields: [], joints: [], rules: [],
    bodies: [{ id: 'spinner', shape: { kind: 'box', width: 1, height: 0.2 }, position: { x: 0, y: 0 }, angularVelocity: 60 }]
  }))
  await page.evaluate(() => window.__sim.play())
  await page.waitForTimeout(3000)
  await page.evaluate(() => window.__sim.select('spinner'))
  await page.waitForTimeout(400)
  const t = await inspectorText()
  await page.screenshot({ path: join(SHOTS, '05b-angle-after-shake.png') })
  const spun = (await bodies()).find(b => b.id === 'spinner')
  // Only consider read-outs that are plainly an angle, so a large mass or position cannot
  // masquerade as this defect.
  const angleLines = t.split('\n').filter(l => /angle|θ|rot/i.test(l))
  const nums = angleLines.flatMap(l => [...l.matchAll(/-?\d+\.?\d*/g)].map(m => parseFloat(m[0])))
  const huge = nums.filter(n => Math.abs(n) > 720)
  say('angle-display', huge.length ? 'BAD' : 'ok',
    huge.length ? `inspector shows ${huge[0]}° — unnormalised (the core angle ${spun ? spun.a.toFixed(1) : '?'} rad is legitimately unbounded; wrapping for display is the UI's job)`
      : `nothing out of range shown (core angle ${spun ? spun.a.toFixed(1) : '?'} rad)`)
}

// ───────────────────── 7. malformed scene input ─────────────────────
for (const [label, q] of [['missing', 'scenes/does-not-exist.json'], ['traversal', '../package.json'], ['absolute', '/etc/hosts']]) {
  const before = errors.length
  await page.goto(`${base}/?scene=${encodeURIComponent(q)}`, { waitUntil: 'load' }).catch(() => {})
  await page.waitForTimeout(1500)
  const alive = await page.evaluate(() => !!window.__sim?.world).catch(() => false)
  await page.screenshot({ path: join(SHOTS, `06-scene-${label}.png`) })
  say(`bad-scene-${label}`, alive ? (errors.length > before ? 'WARN' : 'ok') : 'BAD',
    alive ? `app survived${errors.length > before ? `, ${errors.length - before} console errors` : ', handled cleanly'}` : 'app failed to initialise')
}

// ───────────────────── 8. reset spam and step-while-running ─────────────────────
await load('02-stack')
{
  await page.evaluate(() => window.__sim.play())
  for (let i = 0; i < 60; i++) await click('reset')
  await page.waitForTimeout(800)
  const bs = await bodies()
  const finite = bs.every(b => Number.isFinite(b.x) && Number.isFinite(b.y))
  say('reset-spam', finite && bs.length === 11 ? 'ok' : 'BAD', `${bs.length} bodies after 60 resets while running, all finite: ${finite}`)

  await page.evaluate(() => window.__sim.play())
  const s0 = await page.evaluate(() => window.__sim.stats().steps)
  await click('step')
  await page.waitForTimeout(120)
  const s1 = await page.evaluate(() => window.__sim.stats().steps)
  const paused = await page.evaluate(() => window.__sim.isPaused())
  say('step-while-running', 'ok', `step while playing: steps ${s0} -> ${s1}, isPaused now ${paused}`)
}

// ───────────────────── 9. zoom extremes ─────────────────────
await load('08-stress-300')
{
  const cb = await canvasBox()
  const cx = cb.x + cb.w / 2, cy = cb.y + cb.h / 2
  await page.mouse.move(cx, cy)
  for (let i = 0; i < 80; i++) await page.mouse.wheel(0, 120)
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(SHOTS, '07-zoomed-out.png') })
  const outOk = await page.evaluate(() => { const p = window.__sim.worldToScreen({ x: 0, y: 0 }); return Number.isFinite(p.x) && Number.isFinite(p.y) })
  for (let i = 0; i < 160; i++) await page.mouse.wheel(0, -120)
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(SHOTS, '08-zoomed-in.png') })
  const inOk = await page.evaluate(() => { const p = window.__sim.worldToScreen({ x: 0, y: 0 }); return Number.isFinite(p.x) && Number.isFinite(p.y) })
  const fps = await page.evaluate(() => new Promise(r => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 1500 ? requestAnimationFrame(f) : r(n / 1.5) }; requestAnimationFrame(f) }))
  say('zoom-extremes', outOk && inOk ? 'ok' : 'BAD', `worldToScreen finite at both clamps; ${fps.toFixed(0)} fps fully zoomed in on 300 bodies`)
}

// ───────────────────── 10. undo/redo, if present ─────────────────────
await load('02-stack')
{
  if (!(await has('tool-box'))) say('undo-redo', 'ABSENT', 'no box tool')
  else {
    const n0 = (await bodies()).length
    await click('tool-box')
    const cb = await canvasBox()
    const a = { x: cb.x + cb.w * 0.35, y: cb.y + cb.h * 0.25 }, b = { x: cb.x + cb.w * 0.45, y: cb.y + cb.h * 0.37 }
    await page.mouse.move(a.x, a.y); await page.mouse.down()
    for (let i = 1; i <= 12; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / 12, a.y + (b.y - a.y) * i / 12); await page.waitForTimeout(16) }
    await page.mouse.up(); await page.waitForTimeout(400)
    const n1 = (await bodies()).length
    const undo = page.locator('[data-testid="undo"], button:has-text("Undo")').first()
    if (!(await undo.count())) say('undo-redo', 'ABSENT', `created ${n1 - n0} body; no undo control found`)
    else {
      await undo.click().catch(() => {})
      await page.waitForTimeout(400)
      const n2 = (await bodies()).length
      say('undo-redo', n2 === n0 ? 'ok' : 'WARN', `create ${n0}->${n1}, undo -> ${n2}`)
    }
  }
}

say('console-clean', errors.length ? 'BAD' : 'ok', `${errors.length} console errors / uncaught exceptions, ${warnings.length} warnings`)
if (errors.length) errors.slice(0, 5).forEach(e => console.log('      ERR: ' + e))
if (warnings.length) console.log('      first warning: ' + warnings[0])

const bad = out.filter(o => o.verdict === 'BAD').length, warn = out.filter(o => o.verdict === 'WARN').length
console.log(`\n${NAME}: ${out.length - bad - warn} ok/absent, ${warn} warn, ${bad} bad`)
writeFileSync(join(LAB, 'results', `ui-adversarial-${NAME}.json`), JSON.stringify({ arm: ARM, out, errors, warnings: warnings.slice(0, 20) }, null, 2))

await browser.close(); server.kill('SIGTERM'); setTimeout(() => server.kill('SIGKILL'), 3000)
