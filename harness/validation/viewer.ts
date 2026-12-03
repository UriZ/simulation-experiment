/**
 * Scene inspector for the lab. Renders the eight benchmark scenes using the planck adapter,
 * so the scenes themselves can be eyeballed before either arm is asked to reproduce them.
 *
 * This is not a reference implementation of the spec's UI and no arm ever sees it. It exists
 * to answer one question: are the benchmark scenes any good?
 */
import { loadScene } from './src/core/index'
import s01 from './scenes/01-projectile.json'
import s02 from './scenes/02-stack.json'
import s03 from './scenes/03-ramp-friction.json'
import s04 from './scenes/04-pendulum.json'
import s05 from './scenes/05-newtons-cradle.json'
import s06 from './scenes/06-attractor.json'
import s07 from './scenes/07-domino-rules.json'
import s08 from './scenes/08-stress-300.json'

const SCENES: Record<string, any> = {
  '01-projectile': s01, '02-stack': s02, '03-ramp-friction': s03, '04-pendulum': s04,
  '05-newtons-cradle': s05, '06-attractor': s06, '07-domino-rules': s07, '08-stress-300': s08
}

const canvas = document.getElementById('view') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!
const sel = document.getElementById('scene') as HTMLSelectElement
const hud = document.getElementById('hud')!

let world: any, name = '01-projectile', running = true
let cam = { x: 0, y: 6, scale: 28 }
const CAMS: Record<string, any> = {
  '01-projectile': { x: 4, y: 6, scale: 26 },
  '02-stack': { x: 0, y: 6, scale: 34 },
  '03-ramp-friction': { x: 0, y: 4, scale: 20 },
  '04-pendulum': { x: 0, y: 3, scale: 48 },
  '05-newtons-cradle': { x: 0, y: 3.5, scale: 44 },
  '06-attractor': { x: 0, y: 0, scale: 32 },
  '07-domino-rules': { x: -1, y: 3, scale: 34 },
  '08-stress-300': { x: 0, y: 7, scale: 17 }
}

function load (n: string) {
  name = n
  world = loadScene(JSON.parse(JSON.stringify(SCENES[n])))
  cam = { ...CAMS[n] }
}

const toScreen = (p: { x: number; y: number }) => ({
  x: canvas.width / 2 + (p.x - cam.x) * cam.scale,
  y: canvas.height / 2 - (p.y - cam.y) * cam.scale
})

function localVerts (shape: any): { x: number; y: number }[] | null {
  if (shape.kind === 'box') {
    const w = shape.width / 2, h = shape.height / 2
    return [{ x: -w, y: -h }, { x: w, y: -h }, { x: w, y: h }, { x: -w, y: h }]
  }
  if (shape.kind === 'polygon') return shape.points
  return null
}

let frames = 0, fps = 0, lastT = performance.now()

function draw () {
  ctx.fillStyle = '#0d1526'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  // world grid, one line per metre
  ctx.strokeStyle = '#152036'; ctx.lineWidth = 1
  const left = cam.x - canvas.width / 2 / cam.scale, right = cam.x + canvas.width / 2 / cam.scale
  const bot = cam.y - canvas.height / 2 / cam.scale, top = cam.y + canvas.height / 2 / cam.scale
  ctx.beginPath()
  for (let x = Math.floor(left); x <= right; x++) { const p = toScreen({ x, y: 0 }); ctx.moveTo(p.x, 0); ctx.lineTo(p.x, canvas.height) }
  for (let y = Math.floor(bot); y <= top; y++) { const p = toScreen({ x: 0, y }); ctx.moveTo(0, p.y); ctx.lineTo(canvas.width, p.y) }
  ctx.stroke()

  // joints, drawn under the bodies
  ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5
  for (const j of world.__joints()) {
    const a = world.getBody(j.a)
    const pa = a ? toScreen(a.position) : null
    const other = j.b ? world.getBody(j.b)?.position : (j.anchorB ?? j.anchor)
    if (!pa || !other) continue
    const pb = toScreen(other)
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke()
    ctx.beginPath(); ctx.arc(pb.x, pb.y, 3, 0, Math.PI * 2); ctx.fillStyle = '#64748b'; ctx.fill()
  }

  for (const b of world.bodies()) {
    const shape = world.__shape(b.id)
    if (!shape) continue
    const isStatic = !Number.isFinite(b.mass)
    const sensor = world.__isSensor(b.id)
    ctx.lineWidth = 2
    ctx.setLineDash(sensor ? [5, 4] : [])
    ctx.strokeStyle = sensor ? '#f0a35e' : isStatic ? '#5b6a84' : b.asleep ? '#4a5a78' : '#a78bfa'
    ctx.fillStyle = sensor ? 'rgba(240,163,94,.07)' : isStatic ? '#16233d' : b.asleep ? '#141d31' : '#2a1f4d'

    const verts = localVerts(shape)
    if (verts) {
      const c = Math.cos(b.angle), s = Math.sin(b.angle)
      ctx.beginPath()
      verts.forEach((v, i) => {
        const p = toScreen({ x: b.position.x + v.x * c - v.y * s, y: b.position.y + v.x * s + v.y * c })
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)
      })
      ctx.closePath(); ctx.fill(); ctx.stroke()
    } else {
      const p = toScreen(b.position), r = shape.radius * cam.scale
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(p.x, p.y)                       // spoke, so rotation is visible
      ctx.lineTo(p.x + Math.cos(-b.angle) * r, p.y + Math.sin(-b.angle) * r); ctx.stroke()
    }
  }
  ctx.setLineDash([])

  const st = world.stats()
  hud.textContent = `${name}   ${st.bodyCount} bodies   ${st.contactCount} contacts   ` +
    `step ${st.stepTimeMs.toFixed(1)}ms   ${fps.toFixed(0)} fps   score ${world.score()}   ` +
    `${running ? 'running' : 'paused'}`
}

function frame () {
  if (running) for (let i = 0; i < 1; i++) world.step()
  frames++
  const now = performance.now()
  if (now - lastT > 500) { fps = frames / ((now - lastT) / 1000); frames = 0; lastT = now }
  draw()
  requestAnimationFrame(frame)
}

Object.keys(SCENES).forEach(n => { const o = document.createElement('option'); o.value = o.textContent = n; sel.appendChild(o) })
sel.onchange = () => load(sel.value)
document.getElementById('play')!.onclick = () => { running = !running }
document.getElementById('step')!.onclick = () => { running = false; world.step(); draw() }
document.getElementById('reset')!.onclick = () => load(name)
canvas.onwheel = e => { e.preventDefault(); cam.scale *= e.deltaY < 0 ? 1.1 : 0.9 }

;(window as any).__lab = { load: (n: string) => load(n), world: () => world, pause: () => { running = false }, play: () => { running = true } }

load(name)
frame()
