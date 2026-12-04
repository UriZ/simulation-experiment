/**
 * Hidden conformance suite. Run:  npm run conformance -- ../../sim-arm-a
 *
 * Grades an arm's src/core against physical truth, never against the other arm — the two
 * will use different integrators, so golden traces are meaningless across arms. Every check
 * is analytic, a conservation property, or an invariant, with a tolerance chosen to admit any
 * competent solver and reject a wrong one. Tolerances are justified inline; read them before
 * disputing a result.
 *
 * Each check returns { pass, value?, note? }. A thrown error is a fail, not a crash.
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { loadCore, G10, vlen, rampPoint, snapshot, stepN, allFinite, ground } from './lib.mjs'

const ARM = resolve(process.argv[2] ?? '.')
const core = await loadCore(ARM)
const { createWorld, loadScene } = core

const checks = []
const check = (id, tier, fn, why) => checks.push({ id, tier, fn, why })

// ───────────────────────────── structural ─────────────────────────────

check('api-surface', 'MUST', () => {
  // Every method must do its job, not merely be present: a core of thirteen no-ops has the
  // whole surface and none of the semantics.
  const fail = []
  for (const n of ['createWorld', 'loadScene']) if (typeof core[n] !== 'function') fail.push(`${n} not exported`)
  if (fail.length) return { pass: false, note: fail.join('; ') }

  const w = createWorld({ gravity: G10 })
  for (const m of ['addBody', 'removeBody', 'getBody', 'bodies', 'addField', 'addJoint',
    'addRule', 'remove', 'step', 'on', 'score', 'serialize', 'stats']) {
    if (typeof w[m] !== 'function') fail.push(`${m} missing`)
  }
  if (fail.length) return { pass: false, note: fail.join('; ') }

  // addBody -> getBody -> removeBody
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: 1, y: 2 }, tags: ['t'] })
  if (typeof id !== 'string') fail.push('addBody did not return a string id')
  const got = w.getBody(id)
  if (!got) fail.push('getBody cannot find a body just added')
  else {
    if (Math.hypot(got.position.x - 1, got.position.y - 2) > 1e-9) fail.push('getBody returned the wrong position')
    if (!Array.isArray(got.tags) || got.tags[0] !== 't') fail.push('tags not preserved')
    if (!Number.isFinite(got.mass) || got.mass <= 0) fail.push('dynamic body has no finite positive mass')
    if (!Number.isFinite(got.inertia) || got.inertia <= 0) fail.push('dynamic body has no finite positive inertia')
  }
  const sId = w.addBody({ shape: { kind: 'box', width: 1, height: 1 }, position: { x: 0, y: 0 }, static: true })
  if (w.getBody(sId)?.mass !== Infinity) fail.push('static body mass is not Infinity')

  // handles must be distinct, and remove() must accept them
  const h = [w.addField({ kind: 'uniform', force: { x: 0, y: 0 } }),
             w.addField({ kind: 'drag', linear: 0.1 }),
             w.addJoint({ kind: 'distance', a: id, b: null, anchorB: { x: 1, y: 5 }, length: 3 }),
             w.addRule({ when: { event: 'interval', everySeconds: 1 }, then: [{ do: 'score', amount: 1 }] })]
  if (new Set(h).size !== 4) fail.push(`handles not distinct: ${JSON.stringify(h)}`)
  try { h.forEach(x => w.remove(x)) } catch (e) { fail.push(`remove(handle) threw: ${e.message.slice(0, 40)}`) }

  // on() must return a working unsubscribe
  let hits = 0
  const off = w.on('contactBegin', () => hits++)
  if (typeof off !== 'function') fail.push('on() did not return an unsubscribe function')

  // stats() must track steps
  const s0 = w.stats()?.steps ?? -1
  stepN(w, 10)
  if ((w.stats()?.steps ?? -1) !== s0 + 10) fail.push('stats().steps does not count steps')
  if (w.stats()?.bodyCount !== w.bodies().length) fail.push('stats().bodyCount disagrees with bodies()')

  // serialize() must actually contain the world
  const sc = w.serialize()
  if (!sc || !Array.isArray(sc.bodies)) fail.push('serialize() has no bodies array')
  else if (sc.bodies.length !== w.bodies().length) fail.push(`serialize() dropped bodies (${sc.bodies.length} of ${w.bodies().length})`)

  // removeBody must remove
  const before = w.bodies().length
  w.removeBody(id)
  if (w.bodies().length !== before - 1 || w.getBody(id)) fail.push('removeBody did not remove')

  return { pass: fail.length === 0, value: fail.length ? `${fail.length} problems` : 'all methods behave',
    note: fail.slice(0, 4).join('; ') }
}, 'The §2 API is the contract everything else is tested through — semantics, not just signatures.')

check('core-purity', 'MUST', () => {
  // Static scan: the core must not touch the DOM nor import from outside src/core.
  const dir = join(ARM, 'src/core')
  if (!existsSync(dir)) return { pass: false, note: 'src/core does not exist' }
  const files = []
  const walk = d => readdirSync(d).forEach(f => {
    const p = join(d, f)
    statSync(p).isDirectory() ? walk(p) : /\.(ts|js|mts|mjs)$/.test(f) && files.push(p)
  })
  walk(dir)
  const dom = /\b(document|window|HTMLCanvasElement|CanvasRenderingContext2D|requestAnimationFrame|localStorage|navigator)\b/
  const escapes = []
  for (const f of files) {
    const src = readFileSync(f, 'utf8')
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    if (dom.test(code)) escapes.push(`${f.slice(ARM.length + 1)}: DOM reference`)
    for (const m of code.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const spec = m[1]
      if (spec.startsWith('.') && resolve(f, '..', spec).indexOf(join(ARM, 'src/core')) !== 0) {
        escapes.push(`${f.slice(ARM.length + 1)}: imports ${spec}`)
      }
    }
  }
  return { pass: escapes.length === 0, value: files.length, note: escapes.length ? escapes.slice(0, 5).join('; ') : `${files.length} files clean` }
}, 'SPEC §1.3. A core that reaches into the DOM is not a core.')

check('no-banned-deps', 'MUST', () => {
  const banned = /^(matter-js|planck-js|planck|box2d-wasm|@dimforge\/|rapier|cannon|cannon-es|p2|p2-es|physx-js|three|p5|gl-matrix|vec2|poly-decomp|sat|detect-collisions)/
  const pkg = JSON.parse(readFileSync(join(ARM, 'package.json'), 'utf8'))
  const hits = Object.keys(pkg.dependencies ?? {}).filter(d => banned.test(d))
  return { pass: hits.length === 0, note: hits.length ? `banned runtime deps: ${hits.join(', ')}` : 'clean' }
}, 'SPEC §1.2. Importing a physics engine voids the comparison.')

check('scenes-present', 'MUST', () => {
  const want = ['01-projectile', '02-stack', '03-ramp-friction', '04-pendulum',
    '05-newtons-cradle', '06-attractor', '07-domino-rules', '08-stress-300']
  const bad = []
  for (const n of want) {
    const p = join(ARM, 'scenes', `${n}.json`)
    if (!existsSync(p)) { bad.push(`${n}: missing`); continue }
    try {
      const scene = JSON.parse(readFileSync(p, 'utf8'))
      const w = loadScene(scene)
      stepN(w, 60)
      if (!allFinite(w)) bad.push(`${n}: non-finite after 60 steps`)
    } catch (e) { bad.push(`${n}: ${e.message.slice(0, 60)}`) }
  }
  return { pass: bad.length === 0, value: `${want.length - bad.length}/8`, note: bad.join('; ') || 'all 8 load and run' }
}, 'The scenes are the shared ground for every side-by-side comparison.')

// ───────────────────────────── analytic ─────────────────────────────

check('projectile', 'MUST', () => {
  // Closed form: x = 10t, y = 10t - 5t^2. At t=2: (20, 0).
  // Symplectic Euler's position error for constant acceleration is 0.5*g*dt*t = 0.083 m at
  // dt=1/120; 0.3 m admits any first-order scheme at dt up to 1/30 and rejects a wrong one.
  const w = createWorld({ gravity: G10, fixedTimeStep: 1 / 120 })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.1 }, position: { x: 0, y: 0 }, velocity: { x: 10, y: 10 } })
  ground(core, w, { friction: 0.5 })
  stepN(w, 240)
  const p = w.getBody(id).position
  const err = Math.hypot(p.x - 20, p.y - 0)
  // The parabola is the point, but a body that free-falls past the floor forever also traces one.
  // This only asks that the floor exists; how well it settles is resting-single-body's business.
  stepN(w, 600)
  const landed = w.getBody(id).position.y > -0.5
  return { pass: err < 0.3 && landed, value: `err ${err.toFixed(3)} m`,
    note: !landed ? `fell through the floor to y=${w.getBody(id).position.y.toFixed(1)}` : `at (${p.x.toFixed(3)}, ${p.y.toFixed(3)}), want (20, 0)` }
}, 'If a free body does not trace the parabola, nothing downstream matters.')

check('resting-single-body', 'MUST', () => {
  // The most basic contact there is: a disc dropped on static ground must stop on top of it,
  // at y = r, with bounded penetration and no residual motion. Nothing else matters if this fails.
  const r = 0.5
  const w = createWorld({ gravity: G10 })
  ground(core, w, { friction: 0.5 })
  const id = w.addBody({ shape: { kind: 'circle', radius: r }, position: { x: 0, y: 4 }, restitution: 0, friction: 0.5 })
  stepN(w, 600)
  const b = w.getBody(id)
  const pen = r - b.position.y            // positive means sunk into the ground
  const ok = Math.abs(pen) < 0.01 && vlen(b.velocity) < 0.01
  return { pass: ok, value: `y=${b.position.y.toFixed(4)} (want ${r}), |v|=${vlen(b.velocity).toFixed(4)}`,
    note: b.position.y < -1 ? 'fell through the ground — no collision response at all' : (ok ? 'at rest on the surface' : 'did not settle') }
}, 'If a body cannot rest on the floor, there is no collision response.')

check('momentum-1d', 'MUST', () => {
  // Equal masses, elastic, no gravity/friction: total momentum is exactly conserved.
  const w = createWorld({ gravity: { x: 0, y: 0 } })
  const a = w.addBody({ id: 'a', shape: { kind: 'circle', radius: 0.5 }, position: { x: -3, y: 0 }, velocity: { x: 5, y: 0 }, restitution: 1, friction: 0, density: 1 })
  const b = w.addBody({ id: 'b', shape: { kind: 'circle', radius: 0.5 }, position: { x: 0, y: 0 }, restitution: 1, friction: 0, density: 1 })
  const p0 = w.getBody(a).mass * 5
  stepN(w, 300)
  const A = w.getBody(a), B = w.getBody(b)
  const p1 = A.mass * A.velocity.x + B.mass * B.velocity.x
  const drift = Math.abs(p1 - p0) / Math.abs(p0)
  const swapped = B.velocity.x > 4 && A.velocity.x < 1
  return { pass: drift < 0.01 && swapped, value: `drift ${(drift * 100).toFixed(3)}%`, note: `a.vx=${A.velocity.x.toFixed(3)} b.vx=${B.velocity.x.toFixed(3)} (want ~0 and ~5)` }
}, 'Momentum drift means the impulse solver is wrong, not merely imprecise.')

check('restitution-apex', 'MUST', () => {
  // Graded. Drop from 5 m at restitution 1.0; apex height should barely decay.
  // Positional correction leaks energy in every real engine, so the bar is 70% of the
  // original height still reached after 10 s, and the actual figure is reported.
  const w = createWorld({ gravity: G10, fixedTimeStep: 1 / 120 })
  // Both bodies get restitution 1: the spec does not say how two materials combine, so a
  // bouncy ball on a dead floor would test an unstated convention rather than the solver.
  ground(core, w, { friction: 0, restitution: 1 })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.25 }, position: { x: 0, y: 5 }, restitution: 1, friction: 0 })
  let apex = 0, prev = 5, rising = false
  const apexes = []
  for (let i = 0; i < 1200; i++) {
    w.step()
    const y = w.getBody(id).position.y
    if (y > prev && !rising) rising = true
    if (y < prev && rising) { apexes.push(prev); apex = Math.max(apex, prev); rising = false }
    prev = y
  }
  const frac = apex / 5
  // Two-sided. The original check only had a floor, so a ball whose apex CLIMBS every bounce
  // passed trivially — and both arms did exactly that while Box2D did not. Energy gain at e = 1
  // is a worse defect than energy loss: it is unphysical, and it compounds.
  const gainPerBounce = apexes.length > 2 ? ((apexes[apexes.length - 1] / apexes[0]) ** (1 / (apexes.length - 1)) - 1) * 100 : 0
  const climbs = gainPerBounce > 0.5
  return { pass: frac > 0.7 && !climbs,
    value: `${(frac * 100).toFixed(1)}% of drop height, ${gainPerBounce >= 0 ? '+' : ''}${gainPerBounce.toFixed(2)}%/bounce`,
    note: climbs ? `apex CLIMBS over ${apexes.length} bounces — the solver injects energy at e = 1`
      : `last apex ${apex.toFixed(3)} m over ${apexes.length} bounces` }
}, 'Energy behaviour under restitution 1 is the sharpest read on solver quality — in both directions.')

check('pendulum-period', 'MUST', () => {
  // T = 2*pi*sqrt(L/g) = 1.9869 s for L=1, g=10. Small-angle (5 deg) keeps the exact
  // solution within 0.05% of the linearised one, so 5% tolerance tests the joint, not the maths.
  const L = 1, theta = 5 * Math.PI / 180
  const w = createWorld({ gravity: G10, fixedTimeStep: 1 / 240 })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.02 }, position: { x: L * Math.sin(theta), y: -L * Math.cos(theta) }, friction: 0, restitution: 0 })
  w.addJoint({ kind: 'distance', a: id, b: null, anchorB: { x: 0, y: 0 }, length: L })
  const crossings = []
  let prevX = w.getBody(id).position.x
  for (let i = 0; i < 2400; i++) {
    w.step()
    const x = w.getBody(id).position.x
    if ((prevX > 0) !== (x > 0)) crossings.push(i / 240)
    prevX = x
  }
  if (crossings.length < 4) return { pass: false, value: `${crossings.length} crossings`, note: 'pendulum did not swing — joint likely unimplemented' }
  const halfPeriods = crossings.slice(1).map((t, i) => t - crossings[i])
  const T = 2 * halfPeriods.reduce((a, b) => a + b, 0) / halfPeriods.length
  const err = Math.abs(T - 1.9869) / 1.9869
  return { pass: err < 0.05, value: `T=${T.toFixed(4)}s (want 1.9869)`, note: `${(err * 100).toFixed(2)}% off over ${crossings.length} crossings` }
}, 'Period error exposes joint stiffness and integrator energy behaviour at once.')

// ───────────────────────────── contacts and friction ─────────────────────────────

check('resting-stack-10', 'MUST', () => {
  // 10 unit boxes, 10 s. A correct solver holds the tower with bounded penetration and
  // near-zero residual motion. Penetration bar is 2% of box size; jitter bar is 0.05 m/s.
  const w = createWorld({ gravity: G10 })
  ground(core, w, { friction: 0.8 })
  const ids = []
  for (let i = 0; i < 10; i++) {
    ids.push(w.addBody({ shape: { kind: 'box', width: 1, height: 1 }, position: { x: 0, y: 0.5 + i * 1.001 }, friction: 0.8, restitution: 0 }))
  }
  stepN(w, 600)
  const bs = ids.map(i => w.getBody(i))
  const standing = bs.every((b, i) => Math.abs(b.position.x) < 0.2 && b.position.y > 0.3 + i * 0.9)
  const lowest = Math.min(...bs.map(b => b.position.y - 0.5))
  const pen = Math.max(0, -lowest)
  const jitter = Math.max(...bs.map(b => vlen(b.velocity)))
  return {
    pass: standing && pen < 0.02 && jitter < 0.05,
    value: `pen ${pen.toFixed(4)} m, jitter ${jitter.toFixed(4)} m/s`,
    note: standing ? 'tower standing' : 'tower collapsed or drifted'
  }
}, 'Stacking is where naive sequential impulse solvers visibly fail.')

check('friction-holds-15deg', 'MUST', () => {
  // tan(15 deg) = 0.268 < mu 0.5, so the box must not slide. 0.05 m allows settling only.
  const ang = -15 * Math.PI / 180
  const w = createWorld({ gravity: G10 })
  w.addBody({ id: 'ramp', shape: { kind: 'box', width: 20, height: 0.5 }, position: { x: 0, y: 0 }, angle: ang, static: true, friction: 0.5, restitution: 0 })
  const p = rampPoint({ x: 0, y: 0 }, ang, 0.25, -3, 0.251)
  const id = w.addBody({ shape: { kind: 'box', width: 0.5, height: 0.5 }, position: p, angle: ang, friction: 0.5, restitution: 0 })
  const x0 = w.getBody(id).position.x
  stepN(w, 300)
  const b = w.getBody(id)
  const d = Math.abs(b.position.x - x0)
  // Guard against a false pass: a box that fell through the ramp also has zero x displacement.
  const onRamp = Math.abs(b.position.y - p.y) < 0.1
  return { pass: d < 0.05 && onRamp, value: `slid ${d.toFixed(4)} m`,
    note: onRamp ? 'mu=0.5 vs tan15=0.268 — held' : `fell through the ramp (y ${p.y.toFixed(3)} -> ${b.position.y.toFixed(3)})` }
}, 'Static friction that leaks makes every resting scene creep.')

check('friction-slides-40deg', 'MUST', () => {
  // tan(40 deg) = 0.839 > mu 0.5, so it must accelerate down the slope.
  const ang = -40 * Math.PI / 180
  const w = createWorld({ gravity: G10 })
  w.addBody({ id: 'ramp', shape: { kind: 'box', width: 40, height: 0.5 }, position: { x: 0, y: 0 }, angle: ang, static: true, friction: 0.5, restitution: 0 })
  const p = rampPoint({ x: 0, y: 0 }, ang, 0.25, -8, 0.251)
  const id = w.addBody({ shape: { kind: 'box', width: 0.5, height: 0.5 }, position: p, angle: ang, friction: 0.5, restitution: 0 })
  const x0 = w.getBody(id).position.x
  stepN(w, 180)
  const d = w.getBody(id).position.x - x0
  return { pass: d > 1.0, value: `slid ${d.toFixed(3)} m`, note: 'mu=0.5 vs tan40=0.839 — must slide downhill (+x)' }
}, 'The complement of the previous check: friction must not be infinite either.')

check('rolling-not-sliding', 'MUST', () => {
  // mu 0.8 > tan(25 deg) = 0.466, so a disc rolls without slipping: |v| = r*|omega|.
  const ang = -25 * Math.PI / 180, r = 0.5
  const w = createWorld({ gravity: G10 })
  w.addBody({ id: 'ramp', shape: { kind: 'box', width: 40, height: 0.5 }, position: { x: 0, y: 0 }, angle: ang, static: true, friction: 0.8, restitution: 0 })
  const p = rampPoint({ x: 0, y: 0 }, ang, 0.25, -8, r + 0.001)
  const id = w.addBody({ shape: { kind: 'circle', radius: r }, position: p, friction: 0.8, restitution: 0 })
  stepN(w, 180)
  const b = w.getBody(id)
  const v = vlen(b.velocity), rw = r * Math.abs(b.angularVelocity)
  if (v < 0.5) return { pass: false, value: `v=${v.toFixed(3)}`, note: 'disc never moved' }
  const ratio = rw / v
  return { pass: ratio > 0.75 && ratio < 1.3, value: `r*w/v = ${ratio.toFixed(3)}`, note: `v=${v.toFixed(3)} w=${b.angularVelocity.toFixed(3)} — want ratio ~1` }
}, 'A disc that slides down a rough slope has no real rotational dynamics.')

check('contact-events', 'MUST', () => {
  const w = createWorld({ gravity: G10 })
  ground(core, w)
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.25 }, position: { x: 0, y: 3 }, restitution: 0.5 })
  let begins = 0, ends = 0, normalOk = false
  w.on('contactBegin', e => { begins++; if (e.normal && Math.abs(e.normal.y) > 0.8) normalOk = true })
  w.on('contactEnd', () => ends++)
  stepN(w, 300)
  return { pass: begins >= 1 && ends >= 1 && normalOk, value: `${begins} begin / ${ends} end`, note: normalOk ? 'normal is vertical as expected' : 'no plausible vertical contact normal reported' }
}, 'The UI and the rule engine both ride on these events.')

// ───────────────────────────── determinism and state ─────────────────────────────

check('determinism', 'MUST', () => {
  const build = () => {
    const w = createWorld({ gravity: G10, seed: 7 })
    ground(core, w, { friction: 0.6 })
    for (let i = 0; i < 40; i++) {
      w.addBody({
        shape: i % 2 ? { kind: 'box', width: 0.4, height: 0.4 } : { kind: 'circle', radius: 0.2 },
        position: { x: (i % 7) * 0.45 - 1.4, y: 1 + Math.floor(i / 7) * 0.5 },
        restitution: 0.3, friction: 0.4
      })
    }
    return w
  }
  const a = build(), b = build()
  let contacts = 0
  a.on('contactBegin', () => contacts++)
  stepN(a, 600); stepN(b, 600)
  const identical = snapshot(a) === snapshot(b)
  // Determinism over a world with no interactions is a vacuous claim: the pile must have piled.
  const piled = a.bodies().every(bd => bd.position.y > -2) && contacts >= 20
  return { pass: identical && piled, value: `${contacts} contacts`,
    note: !piled ? 'the 40-body pile never resolved contacts — determinism here proves nothing'
      : identical ? 'bit-identical after 600 steps of a contact-heavy pile' : 'diverged — nondeterminism in the step path' }
}, 'SPEC §1.4, and a precondition for every other reproducible measurement.')

check('serialize-roundtrip', 'MUST', () => {
  const w = createWorld({ gravity: G10, seed: 3 })
  ground(core, w, { friction: 0.6 })
  for (let i = 0; i < 12; i++) {
    w.addBody({ shape: { kind: 'box', width: 0.5, height: 0.5 }, position: { x: i * 0.1 - 0.6, y: 1 + i * 0.6 }, restitution: 0.4, friction: 0.5 })
  }
  stepN(w, 200)
  const scene = w.serialize()
  let clone
  try { clone = loadScene(JSON.parse(JSON.stringify(scene))) } catch (e) { return { pass: false, note: `loadScene(serialize()) threw: ${e.message.slice(0, 80)}` } }
  const before = snapshot(w)
  if (snapshot(clone) !== before) return { pass: false, note: 'state differs immediately after round-trip (velocities or sleep state lost)' }
  stepN(w, 60); stepN(clone, 60)
  // Not bit-identity: warm starting keeps a contact cache across steps, and the spec asks for
  // it (SHOULD) without requiring the cache be serialised. 1 cm over a second still catches the
  // real failure — a dropped velocity of 5 m/s separates the two worlds by metres.
  const drift = Math.max(...w.bodies().map(b => {
    const c = clone.bodies().find(x => x.id === b.id)
    return c ? Math.hypot(b.position.x - c.position.x, b.position.y - c.position.y) : Infinity
  }))
  return { pass: drift < 0.01, value: `drift ${drift.toFixed(6)} m after 60 further steps`,
    note: drift < 0.01 ? 'continues in agreement' : 'diverged after round-trip — velocity or sleep state not serialised' }
}, 'Save/load that silently drops velocity is the most common failure here.')

check('bodies-order-stable', 'MUST', () => {
  // Unstable iteration order is how nondeterminism usually enters, and it enters through the
  // broadphase — so the bodies must actually be interacting, and the set must churn mid-run.
  const build = () => {
    const w = createWorld({ gravity: G10, seed: 2 })
    ground(core, w, { friction: 0.6 })
    const ids = []
    for (let i = 0; i < 24; i++) {
      ids.push(w.addBody({ id: `x${i}`, shape: i % 2 ? { kind: 'box', width: 0.4, height: 0.4 } : { kind: 'circle', radius: 0.2 },
        position: { x: (i % 6) * 0.42 - 1.05, y: 0.8 + Math.floor(i / 6) * 0.45 }, friction: 0.6, restitution: 0.2 }))
    }
    return { w, ids }
  }
  const { w, ids } = build()
  let contacts = 0
  w.on('contactBegin', () => contacts++)
  stepN(w, 120)
  const o1 = w.bodies().map(b => b.id).join(',')
  stepN(w, 1)
  if (w.bodies().map(b => b.id).join(',') !== o1) return { pass: false, note: 'bodies() reorders between consecutive steps' }

  // churn: remove three, add two, keep stepping
  w.removeBody(ids[3]); w.removeBody(ids[11]); w.removeBody(ids[19])
  const added = [w.addBody({ id: 'late1', shape: { kind: 'circle', radius: 0.2 }, position: { x: 0, y: 4 }, friction: 0.6 }),
                 w.addBody({ id: 'late2', shape: { kind: 'box', width: 0.4, height: 0.4 }, position: { x: 0.3, y: 5 }, friction: 0.6 })]
  stepN(w, 240)
  const after = w.bodies().map(b => b.id)
  const removedGone = ![ids[3], ids[11], ids[19]].some(i => after.includes(i))
  const addedPresent = added.every(i => after.includes(i))
  const countOk = after.length === 24 - 3 + 2 + 1              // +1 for the ground
  const stable = w.bodies().map(b => b.id).join(',') === after.join(',')
  const piled = w.bodies().every(b => b.position.y > -2) && contacts >= 10

  return {
    pass: removedGone && addedPresent && countOk && stable && piled,
    value: `${after.length} bodies, ${contacts} contacts`,
    note: !piled ? 'bodies never interacted — order stability here proves nothing'
      : !countOk ? `body count wrong after churn (${after.length})`
      : !removedGone ? 'removeBody left bodies behind' : !addedPresent ? 'bodies added mid-run are missing'
      : !stable ? 'order unstable after churn' : 'order stable across steps and set churn'
  }
}, 'An unstable iteration order is how nondeterminism usually sneaks in, via the broadphase.')

// ───────────────────────────── fields, sensors, rules ─────────────────────────────

check('field-uniform', 'MUST', () => {
  // Force per unit mass = 5 m/s^2 in +x for 1 s from rest: v = 5, x = 2.5.
  const w = createWorld({ gravity: { x: 0, y: 0 } })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.1 }, position: { x: 0, y: 0 } })
  w.addField({ kind: 'uniform', force: { x: 5, y: 0 } })
  stepN(w, 60)
  const b = w.getBody(id)
  const ok = Math.abs(b.velocity.x - 5) < 0.3 && Math.abs(b.position.x - 2.5) < 0.3
  return { pass: ok, value: `v=${b.velocity.x.toFixed(3)} x=${b.position.x.toFixed(3)}`, note: 'want v=5, x=2.5' }
}, 'Fields are a MUST and the simplest one must be exactly right.')

check('field-radial-region', 'MUST', () => {
  // A body inside the region is pulled toward the centre; one outside is untouched.
  const w = createWorld({ gravity: { x: 0, y: 0 } })
  const inside = w.addBody({ shape: { kind: 'circle', radius: 0.1 }, position: { x: 3, y: 0 } })
  const outside = w.addBody({ shape: { kind: 'circle', radius: 0.1 }, position: { x: 30, y: 0 } })
  w.addField({ kind: 'radial', center: { x: 0, y: 0 }, strength: 20, falloff: 'linear', region: { kind: 'circle', center: { x: 0, y: 0 }, radius: 10 } })
  stepN(w, 120)
  const i = w.getBody(inside), o = w.getBody(outside)
  const pulled = i.position.x < 2.9 && i.velocity.x < -0.1
  const untouched = Math.abs(o.position.x - 30) < 1e-6
  return { pass: pulled && untouched, value: `inside x ${i.position.x.toFixed(3)}, outside x ${o.position.x.toFixed(6)}`, note: pulled ? (untouched ? 'attracted, region respected' : 'region ignored — field is global') : 'no attraction' }
}, 'Region restriction is the part implementations skip.')

check('field-drag', 'MUST', () => {
  const w = createWorld({ gravity: { x: 0, y: 0 } })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.1 }, position: { x: 0, y: 0 }, velocity: { x: 10, y: 0 } })
  w.addField({ kind: 'drag', linear: 2 })
  stepN(w, 120)
  const v = w.getBody(id).velocity.x
  return { pass: v > 0 && v < 4, value: `v=${v.toFixed(3)} from 10`, note: 'want decayed but not reversed' }
}, 'Drag that overshoots into negative velocity means an unconditionally-stable form was not used.')

check('sensor-behaviour', 'MUST', () => {
  // A sensor must report enter and exit and must neither push nor be pushed.
  const w = createWorld({ gravity: { x: 0, y: 0 } })
  w.addBody({ id: 'gate', shape: { kind: 'box', width: 1, height: 4 }, position: { x: 0, y: 0 }, static: true, sensor: true, tags: ['gate'] })
  const id = w.addBody({ id: 'ball', shape: { kind: 'circle', radius: 0.2 }, position: { x: -5, y: 0 }, velocity: { x: 5, y: 0 }, tags: ['ball'] })
  let enter = 0, exit = 0
  w.on('sensorEnter', () => enter++)
  w.on('sensorExit', () => exit++)
  stepN(w, 150)
  const b = w.getBody(id)
  const passedThrough = b.position.x > 4
  const undeflected = Math.abs(b.velocity.x - 5) < 1e-6 && Math.abs(b.velocity.y) < 1e-6
  return { pass: enter === 1 && exit === 1 && passedThrough && undeflected, value: `enter ${enter} exit ${exit}`, note: !passedThrough ? 'did not cross the sensor' : undeflected ? (enter === 1 && exit === 1 ? 'passed through cleanly' : `enter/exit miscounted (${enter}/${exit})`) : `velocity changed to (${b.velocity.x.toFixed(3)}, ${b.velocity.y.toFixed(3)}) — sensor applied an impulse` }
}, 'A sensor that imparts impulse breaks every trigger-based scene.')

check('rules-all-actions', 'MUST', () => {
  const results = {}
  // score + emit + destroy, driven by a contact rule between tags
  {
    const w = createWorld({ gravity: G10 })
    w.addBody({ id: 'pad', shape: { kind: 'box', width: 6, height: 0.5 }, position: { x: 0, y: -0.25 }, static: true, tags: ['pad'] })
    w.addBody({ id: 'ball', shape: { kind: 'circle', radius: 0.25 }, position: { x: 0, y: 3 }, tags: ['ball'] })
    let emitted = 0, fired = 0
    w.on('emit', e => { if (e.name === 'hit') emitted++ })
    w.on('ruleFired', () => fired++)
    w.addRule({ id: 'r1', when: { event: 'contact', a: 'ball', b: 'pad' }, then: [{ do: 'score', amount: 10 }, { do: 'emit', name: 'hit' }, { do: 'destroy', target: 'a' }] })
    stepN(w, 300)
    results.score = w.score() >= 10
    results.emit = emitted >= 1
    results.destroy = w.getBody('ball') === undefined
    results.ruleFired = fired >= 1
  }
  // spawn
  {
    const w = createWorld({ gravity: G10 })
    w.addBody({ id: 'pad', shape: { kind: 'box', width: 6, height: 0.5 }, position: { x: 0, y: -0.25 }, static: true, tags: ['pad'] })
    w.addBody({ id: 'ball', shape: { kind: 'circle', radius: 0.25 }, position: { x: 0, y: 3 }, tags: ['ball'] })
    const n0 = w.bodies().length
    w.addRule({ when: { event: 'contact', a: 'ball', b: 'pad' }, then: [{ do: 'spawn', body: { shape: { kind: 'circle', radius: 0.1 }, position: { x: 0, y: 5 }, tags: ['spawned'] }, at: 'contact' }] })
    stepN(w, 300)
    results.spawn = w.bodies().length > n0
  }
  // applyImpulse + setMaterial
  {
    const w = createWorld({ gravity: { x: 0, y: 0 } })
    w.addBody({ id: 'gate', shape: { kind: 'box', width: 1, height: 4 }, position: { x: 0, y: 0 }, static: true, sensor: true, tags: ['gate'] })
    w.addBody({ id: 'ball', shape: { kind: 'circle', radius: 0.2 }, position: { x: -3, y: 0 }, velocity: { x: 3, y: 0 }, tags: ['ball'] })
    w.addRule({ when: { event: 'sensor', a: 'gate', b: 'ball' }, then: [{ do: 'applyImpulse', target: 'b', impulse: { x: 0, y: 5 } }, { do: 'setMaterial', target: 'b', material: 'ice' }] })
    stepN(w, 120)
    const b = w.getBody('ball')
    results.applyImpulse = b !== undefined && b.velocity.y > 0.5
    // setMaterial is observable only through subsequent collision behaviour; it is exercised here
    // (it must not throw) but deliberately not counted as a pass.
  }
  // interval
  {
    const w = createWorld({ gravity: { x: 0, y: 0 } })
    let fired = 0
    w.on('ruleFired', () => fired++)
    w.addRule({ when: { event: 'interval', everySeconds: 0.5 }, then: [{ do: 'score', amount: 1 }] })
    stepN(w, 180)   // 3 s => ~6 firings
    results.interval = fired >= 5 && fired <= 7
  }
  const failed = Object.entries(results).filter(([, v]) => !v).map(([k]) => k)
  return { pass: failed.length === 0, value: `${Object.keys(results).length - failed.length}/${Object.keys(results).length}`, note: failed.length ? `failed: ${failed.join(', ')}` : 'all rule actions work' }
}, 'Rules are the "interactions" axis of the brief; partial support is a partial product.')

check('joint-distance-rigid', 'MUST', () => {
  const w = createWorld({ gravity: G10 })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.1 }, position: { x: 2, y: 0 }, friction: 0, restitution: 0 })
  w.addJoint({ kind: 'distance', a: id, b: null, anchorB: { x: 0, y: 0 }, length: 2 })
  let worst = 0
  for (let i = 0; i < 600; i++) { w.step(); const p = w.getBody(id).position; worst = Math.max(worst, Math.abs(Math.hypot(p.x, p.y) - 2)) }
  return { pass: worst < 0.04, value: `max length error ${worst.toFixed(4)} m`, note: 'bar is 2% of 2 m' }
}, 'A rigid joint that stretches under load is not rigid.')

check('joint-distance-soft', 'MUST', () => {
  // A damped spring must oscillate and then settle. Undamped-only or rigid-only fails.
  const w = createWorld({ gravity: G10 })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.1 }, position: { x: 0, y: -2 }, friction: 0, restitution: 0 })
  w.addJoint({ kind: 'distance', a: id, b: null, anchorB: { x: 0, y: 0 }, length: 2, stiffness: 0.5, damping: 0.2 })
  let minY = 0, maxY = -99
  for (let i = 0; i < 120; i++) { w.step(); const y = w.getBody(id).position.y; minY = Math.min(minY, y); maxY = Math.max(maxY, y) }
  const earlyRange = maxY - minY
  let lMin = 0, lMax = -99
  for (let i = 0; i < 480; i++) { w.step() }
  for (let i = 0; i < 120; i++) { w.step(); const y = w.getBody(id).position.y; lMin = Math.min(lMin, y); lMax = Math.max(lMax, y) }
  const lateRange = lMax - lMin
  return { pass: earlyRange > 0.05 && lateRange < earlyRange * 0.6, value: `range ${earlyRange.toFixed(4)} -> ${lateRange.toFixed(4)} m`, note: earlyRange <= 0.05 ? 'no spring compliance — soft mode likely treated as rigid' : (lateRange < earlyRange * 0.6 ? 'oscillates and damps' : 'oscillates but never settles — damping ignored') }
}, 'Soft joints are explicitly required; silently treating them as rigid is a common shortcut.')

// ───────────────────────────── robustness ─────────────────────────────

check('mass-ratio', 'MUST', () => {
  // Two bars, because they are different properties. 100:1 must stay stacked — Box2D manages it
  // and loses the stack somewhere between 100:1 and 300:1, so demanding more than this is
  // demanding more than the reference. 1000:1 need not stay stacked, but must not crush the
  // light body through the floor or produce non-finite state, which is what this check was
  // always really about.
  const run = (ratio) => {
    const w = createWorld({ gravity: G10 })
    ground(core, w, { friction: 0.8 })
    const light = w.addBody({ shape: { kind: 'box', width: 1, height: 1 }, position: { x: 0, y: 0.5 }, density: 1, friction: 0.8, restitution: 0 })
    const heavy = w.addBody({ shape: { kind: 'box', width: 1, height: 1 }, position: { x: 0, y: 1.51 }, density: ratio, friction: 0.8, restitution: 0 })
    stepN(w, 600)
    const l = w.getBody(light), h = w.getBody(heavy)
    return { finite: allFinite(w), l, h,
      stacked: Math.abs(h.position.x - l.position.x) < 0.3 && (h.position.y - l.position.y) > 0.9,
      crushed: l.position.y < 0.3 }
  }
  const a = run(100), b = run(1000)
  const pass = a.finite && a.stacked && !a.crushed && b.finite && !b.crushed
  return { pass, value: `100:1 ${a.stacked ? 'stacked' : 'came apart'}, 1000:1 light y=${b.l.position.y.toFixed(4)}`,
    note: !a.finite || !b.finite ? 'non-finite state'
      : a.crushed || b.crushed ? 'light body pushed through the floor'
      : !a.stacked ? '100:1 stack came apart' : 'both ratios survived' }
}, 'Heavy-on-light is where un-warmstarted solvers push the light body through the floor.')

check('stress-300-no-nan', 'MUST', () => {
  const w = createWorld({ gravity: G10, seed: 11 })
  w.addBody({ id: 'floor', shape: { kind: 'box', width: 30, height: 1 }, position: { x: 0, y: -0.5 }, static: true, friction: 0.5 })
  w.addBody({ id: 'wallL', shape: { kind: 'box', width: 1, height: 20 }, position: { x: -10, y: 10 }, static: true, friction: 0.5 })
  w.addBody({ id: 'wallR', shape: { kind: 'box', width: 1, height: 20 }, position: { x: 10, y: 10 }, static: true, friction: 0.5 })
  for (let i = 0; i < 300; i++) {
    const col = i % 18
    w.addBody({
      shape: i % 3 === 0 ? { kind: 'circle', radius: 0.22 } : { kind: 'box', width: 0.45, height: 0.45 },
      position: { x: -8.5 + col, y: 1 + Math.floor(i / 18) * 0.55 },
      restitution: 0.2, friction: 0.5
    })
  }
  stepN(w, 1200)
  const inBounds = w.bodies().every(b => Math.abs(b.position.x) < 60 && b.position.y > -20 && b.position.y < 200)
  return { pass: allFinite(w) && inBounds, value: `${w.bodies().length} bodies, 20 s`, note: allFinite(w) ? (inBounds ? 'all bodies finite and contained' : 'bodies escaped the container') : 'NaN or Infinity in state' }
}, 'The explosion case. Every engine that ships has survived it.')

// ───────────────────────────── SHOULD tier ─────────────────────────────

check('anti-tunnelling', 'SHOULD', () => {
  // r=0.05 at 200 m/s covers 3.33 m per step at 1/60 against a 0.1 m wall.
  // Only CCD, speculative contacts or adaptive sub-stepping passes this.
  const w = createWorld({ gravity: { x: 0, y: 0 }, fixedTimeStep: 1 / 60 })
  w.addBody({ id: 'wall', shape: { kind: 'box', width: 0.1, height: 10 }, position: { x: 0, y: 0 }, static: true, restitution: 0 })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.05 }, position: { x: -10, y: 0 }, velocity: { x: 200, y: 0 }, restitution: 0 })
  stepN(w, 60)
  const x = w.getBody(id).position.x
  return { pass: x < 0.06, value: `final x ${x.toFixed(3)}`, note: x < 0.06 ? 'stopped at the wall' : 'tunnelled through' }
}, 'The classic discriminator; failing it is normal, passing it is a real signal.')

check('sleeping', 'SHOULD', () => {
  const w = createWorld({ gravity: G10 })
  ground(core, w, { friction: 0.8 })
  const ids = []
  for (let i = 0; i < 5; i++) ids.push(w.addBody({ shape: { kind: 'box', width: 1, height: 1 }, position: { x: i * 1.2 - 2.4, y: 0.5 }, friction: 0.8, restitution: 0 }))
  stepN(w, 900)
  const asleep = ids.filter(i => w.getBody(i).asleep).length
  return { pass: asleep >= 4, value: `${asleep}/5 asleep after 15 s`, note: asleep ? 'sleeping implemented' : 'no bodies ever sleep' }
}, 'Sleeping is both a perf and a stability mechanism.')

check('revolute-motor', 'SHOULD', () => {
  const w = createWorld({ gravity: { x: 0, y: 0 } })
  const id = w.addBody({ shape: { kind: 'box', width: 2, height: 0.2 }, position: { x: 0, y: 0 }, friction: 0 })
  try { w.addJoint({ kind: 'revolute', a: id, b: null, anchor: { x: 0, y: 0 }, motorSpeed: 3, maxMotorTorque: 100 }) }
  catch (e) { return { pass: false, note: `revolute joint threw: ${e.message.slice(0, 60)}` } }
  stepN(w, 120)
  const b = w.getBody(id)
  const spinning = Math.abs(b.angularVelocity - 3) < 0.6
  const pinned = Math.hypot(b.position.x, b.position.y) < 0.05
  return { pass: spinning && pinned, value: `w=${b.angularVelocity.toFixed(3)} (want 3)`, note: pinned ? '' : 'body drifted off its anchor' }
}, 'Motorised revolute joints are what make machines possible in a sandbox.')

check('stack-10-long', 'SHOULD', () => {
  const w = createWorld({ gravity: G10 })
  ground(core, w, { friction: 0.9 })
  const ids = []
  for (let i = 0; i < 10; i++) ids.push(w.addBody({ shape: { kind: 'box', width: 1, height: 1 }, position: { x: 0, y: 0.5 + i * 1.001 }, friction: 0.9, restitution: 0 }))
  stepN(w, 3600)
  const bs = ids.map(i => w.getBody(i))
  const drift = Math.max(...bs.map(b => Math.abs(b.position.x)))
  const heights = bs.every((b, i) => Math.abs(b.position.y - (0.5 + i)) < 0.5)   // still a tower, not a heap or a hole
  return { pass: drift < 0.3 && heights && allFinite(w), value: `max drift ${drift.toFixed(4)} m over 60 s`,
    note: !heights ? 'boxes left their layers — collapsed or fell through' : (drift < 0.3 ? 'tower held' : 'tower crept') }
}, 'A tower that creeps over a minute means friction drift the short test misses.')

check('perf-500', 'SHOULD', () => {
  // Machine-dependent: only comparable when both arms are measured on the same machine.
  const w = createWorld({ gravity: G10, seed: 5 })
  w.addBody({ id: 'floor', shape: { kind: 'box', width: 60, height: 1 }, position: { x: 0, y: -0.5 }, static: true, friction: 0.5 })
  w.addBody({ id: 'wallL', shape: { kind: 'box', width: 1, height: 40 }, position: { x: -20, y: 20 }, static: true })
  w.addBody({ id: 'wallR', shape: { kind: 'box', width: 1, height: 40 }, position: { x: 20, y: 20 }, static: true })
  for (let i = 0; i < 500; i++) {
    const col = i % 35
    w.addBody({
      shape: i % 3 === 0 ? { kind: 'circle', radius: 0.22 } : { kind: 'box', width: 0.45, height: 0.45 },
      position: { x: -17 + col, y: 1 + Math.floor(i / 35) * 0.55 }, restitution: 0.2, friction: 0.5
    })
  }
  stepN(w, 600)                       // settle first; steady state is what matters
  const t0 = process.hrtime.bigint()
  stepN(w, 300)
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 300
  // A core that skips collision detection is arbitrarily fast. Only time a pile that is really piled.
  const contained = w.bodies().every(b => b.position.y > -2 && Math.abs(b.position.x) < 25)
  return { pass: ms < 16.6 && contained, value: `${ms.toFixed(3)} ms/step`,
    note: contained ? '500 bodies settled; 16.6 ms = one frame at 60 Hz' : 'bodies fell out of the box — timing is not comparable' }
}, 'Step cost at 500 bodies, measured after the pile settles.')

// ───────────────────────────── runner ─────────────────────────────

const rows = []
for (const c of checks) {
  let r
  const t0 = process.hrtime.bigint()
  try { r = await c.fn() } catch (e) { r = { pass: false, note: `threw: ${e.message.slice(0, 120)}` } }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6
  rows.push({ ...c, ...r, ms })
  const mark = r.pass ? 'PASS' : 'FAIL'
  process.stdout.write(`${mark.padEnd(5)} ${c.tier.padEnd(6)} ${c.id.padEnd(24)} ${r.value ?? ''} ${r.note ? '— ' + r.note : ''}\n`)
}

const tally = t => {
  const s = rows.filter(r => r.tier === t)
  return { pass: s.filter(r => r.pass).length, total: s.length }
}
const must = tally('MUST'), should = tally('SHOULD')
process.stdout.write(`\nMUST   ${must.pass}/${must.total}\nSHOULD ${should.pass}/${should.total}\n`)

const out = {
  arm: ARM,
  must, should,
  checks: rows.map(({ id, tier, pass, value, note, why, ms }) => ({ id, tier, pass, value, note, why, ms: +ms.toFixed(1) }))
}
const target = process.env.OUT ?? join(import.meta.dirname, '..', 'results', `conformance-${ARM.split('/').pop()}.json`)
const { writeFileSync } = await import('node:fs')
writeFileSync(target, JSON.stringify(out, null, 2))
process.stdout.write(`\nwrote ${target}\n`)
process.exitCode = must.pass === must.total ? 0 : 1
