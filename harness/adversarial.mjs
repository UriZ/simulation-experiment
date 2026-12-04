/**
 * Adversarial probes. Run:  node --import tsx adversarial.mjs <arm> [<arm> ...]
 *
 * The conformance suite tests whether the physics is right. This one tests what happens when a
 * caller is hostile, careless, or unlucky: malformed input, degenerate geometry, lifetime bugs,
 * reentrancy, and numeric extremes. The spec is silent on most of it, which is precisely why it
 * is worth probing — silence is where two reasonable implementations diverge and where crashes live.
 *
 * Always run the planck (Box2D) adapter alongside the arms. A probe that "fails" on all three is
 * usually my expectation being wrong, not three engines being wrong.
 *
 * Probes report one of:
 *   OK    — behaved sanely (handled, or rejected cleanly)
 *   WARN  — survived but did something questionable or undocumented
 *   BAD   — crashed, corrupted state, or produced non-finite values
 */
import { resolve } from 'node:path'
import { loadCore, G10, vlen, snapshot, stepN, allFinite, ground, wrapAngle } from './lib.mjs'

const argv = process.argv.slice(2)
const ONLY = (argv.find(a => a.startsWith('--only=')) ?? '').slice(7) || null
const ARMS = argv.filter(a => !a.startsWith('--')).map(a => resolve(a))
const probes = []
const probe = (id, area, fn) => probes.push({ id, area, fn })

const finite = n => Number.isFinite(n)
const bodyFinite = b => finite(b.position.x) && finite(b.position.y) && finite(b.angle) &&
  finite(b.velocity.x) && finite(b.velocity.y) && finite(b.angularVelocity)

// ───────────────────────── malformed construction ─────────────────────────

probe('zero-radius-circle', 'input', (core) => {
  const w = core.createWorld({ gravity: G10 })
  let id
  try { id = w.addBody({ shape: { kind: 'circle', radius: 0 }, position: { x: 0, y: 1 } }) }
  catch (e) { return ['OK', `rejected: ${e.message.slice(0, 50)}`] }
  stepN(w, 60)
  const b = w.getBody(id)
  if (!b) return ['OK', 'accepted then dropped']
  if (!bodyFinite(b)) return ['BAD', 'non-finite state from a zero-radius body']
  return [finite(b.mass) && b.mass > 0 ? 'WARN' : 'WARN', `accepted; mass=${b.mass}, inertia=${b.inertia}`]
})

probe('negative-radius', 'input', (core) => {
  const w = core.createWorld({ gravity: G10 })
  let id
  try { id = w.addBody({ shape: { kind: 'circle', radius: -1 }, position: { x: 0, y: 1 } }) }
  catch (e) { return ['OK', `rejected: ${e.message.slice(0, 50)}`] }
  stepN(w, 60)
  const b = w.getBody(id)
  if (b && !bodyFinite(b)) return ['BAD', 'non-finite state from a negative radius']
  return ['WARN', b ? `accepted; mass=${b.mass}` : 'accepted then dropped']
})

probe('nan-position', 'input', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  w.addBody({ id: 'sane', shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 2 } })
  try { w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: NaN, y: 1 } }) }
  catch (e) { return ['OK', `rejected: ${e.message.slice(0, 50)}`] }
  stepN(w, 120)
  const sane = w.getBody('sane')
  if (!sane || !bodyFinite(sane)) return ['BAD', 'a NaN body corrupted an unrelated body']
  return ['WARN', 'NaN position accepted; other bodies survived']
})

probe('infinite-velocity', 'input', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  w.addBody({ id: 'sane', shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 2 } })
  try { w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: 3, y: 2 }, velocity: { x: Infinity, y: 0 } }) }
  catch (e) { return ['OK', `rejected: ${e.message.slice(0, 50)}`] }
  stepN(w, 120)
  const sane = w.getBody('sane')
  if (!sane || !bodyFinite(sane)) return ['BAD', 'an infinite-velocity body corrupted an unrelated body']
  return ['WARN', 'accepted; neighbours survived']
})

probe('degenerate-polygon', 'input', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  // three collinear points: zero area, no valid normals
  try { w.addBody({ shape: { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }] }, position: { x: 0, y: 2 } }) }
  catch (e) { return ['OK', `rejected: ${e.message.slice(0, 60)}`] }
  stepN(w, 120)
  return allFinite(w) ? ['WARN', 'collinear polygon accepted, world stayed finite'] : ['BAD', 'collinear polygon produced non-finite state']
})

probe('clockwise-polygon', 'input', (core) => {
  // The spec says CCW. A CW polygon has inward normals; a naive SAT will think everything is
  // separated, so the body falls through the floor rather than resting on it.
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  let id
  try {
    id = w.addBody({ shape: { kind: 'polygon', points: [{ x: -0.5, y: -0.5 }, { x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: -0.5 }] },
      position: { x: 0, y: 3 }, friction: 0.5, restitution: 0 })
  } catch (e) { return ['OK', `rejected CW winding: ${e.message.slice(0, 50)}`] }
  stepN(w, 400)
  const b = w.getBody(id)
  if (!b || !bodyFinite(b)) return ['BAD', 'non-finite']
  return b.position.y > -0.5 ? ['OK', `rested at y=${b.position.y.toFixed(3)} — winding handled`]
    : ['WARN', `fell through to y=${b.position.y.toFixed(1)} — CW winding not normalised`]
})

probe('nonconvex-polygon', 'input', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  // an L-shape: not convex, which the spec forbids but callers will still pass
  try {
    w.addBody({ shape: { kind: 'polygon', points: [
      { x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 2 }, { x: 0, y: 2 }] },
      position: { x: 0, y: 3 }, friction: 0.5 })
  } catch (e) { return ['OK', `rejected: ${e.message.slice(0, 60)}`] }
  stepN(w, 300)
  return allFinite(w) ? ['WARN', 'non-convex accepted silently (spec says convex)'] : ['BAD', 'non-convex produced non-finite state']
})

probe('duplicate-ids', 'input', (core) => {
  const w = core.createWorld({ gravity: G10 })
  w.addBody({ id: 'dup', shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 1 } })
  try { w.addBody({ id: 'dup', shape: { kind: 'circle', radius: 0.3 }, position: { x: 5, y: 1 } }) }
  catch (e) { return ['OK', `rejected duplicate id: ${e.message.slice(0, 50)}`] }
  const n = w.bodies().filter(b => b.id === 'dup').length
  if (n < 2) return ['OK', 'deduplicated']
  const got = w.getBody('dup')
  return ['WARN', `two bodies share id "dup"; getBody returns the one at x=${got.position.x} — the other is unreachable`]
})

probe('missing-material', 'input', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  let id
  try { id = w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 2 }, material: 'does-not-exist' }) }
  catch (e) { return ['OK', `rejected unknown material: ${e.message.slice(0, 50)}`] }
  stepN(w, 200)
  const b = w.getBody(id)
  if (!b || !bodyFinite(b)) return ['BAD', 'unknown material produced non-finite state']
  return [finite(b.mass) && b.mass > 0 ? 'OK' : 'BAD', `fell back to mass=${b.mass}`]
})

// ───────────────────────── step contract ─────────────────────────

probe('step-negative-dt', 'step', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 3 } })
  stepN(w, 30)
  const before = snapshot(w)
  try { w.step(-1) } catch (e) { return ['OK', `rejected: ${e.message.slice(0, 50)}`] }
  const b = w.getBody(id)
  if (!bodyFinite(b)) return ['BAD', 'negative dt produced non-finite state']
  return snapshot(w) === before ? ['OK', 'negative dt ignored'] : ['WARN', 'negative dt advanced the world']
})

probe('step-nan-dt', 'step', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 3 } })
  stepN(w, 30)
  try { w.step(NaN) } catch (e) { return ['OK', `rejected: ${e.message.slice(0, 50)}`] }
  const b = w.getBody(id)
  return bodyFinite(b) ? ['OK', 'NaN dt did not corrupt state'] : ['BAD', 'NaN dt produced non-finite state']
})

probe('step-huge-dt', 'step', (core) => {
  // A tab backgrounded for a minute hands the app a 60 s dt. Accumulating 3600 fixed sub-steps
  // in one call is a freeze; integrating 60 s in one step is an explosion. Either is a defect.
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 3 }, restitution: 0 })
  const t0 = Date.now()
  try { w.step(60) } catch (e) { return ['OK', `rejected: ${e.message.slice(0, 50)}`] }
  const ms = Date.now() - t0
  const b = w.getBody(id)
  if (!bodyFinite(b)) return ['BAD', 'non-finite after a 60 s step']
  if (ms > 2000) return ['WARN', `took ${ms} ms — a backgrounded tab would freeze the page`]
  return ['OK', `${ms} ms, y=${b.position.y.toFixed(3)}`]
})

// ───────────────────────── lifetimes and reentrancy ─────────────────────────

probe('remove-jointed-body', 'lifetime', (core) => {
  const w = core.createWorld({ gravity: G10 })
  const a = w.addBody({ id: 'a', shape: { kind: 'circle', radius: 0.2 }, position: { x: 0, y: 0 } })
  const b = w.addBody({ id: 'b', shape: { kind: 'circle', radius: 0.2 }, position: { x: 1, y: 0 } })
  w.addJoint({ kind: 'distance', a, b, length: 1 })
  try { w.removeBody('b') } catch (e) { return ['BAD', `removeBody threw with a joint attached: ${e.message.slice(0, 60)}`] }
  try { stepN(w, 120) } catch (e) { return ['BAD', `stepping after removing a jointed body threw: ${e.message.slice(0, 60)}`] }
  return allFinite(w) ? ['OK', 'dangling joint handled'] : ['BAD', 'non-finite after removing a jointed body']
})

probe('remove-during-contact-event', 'lifetime', (core) => {
  // Removing the body whose contact is being dispatched is the classic reentrancy trap.
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  w.addBody({ id: 'faller', shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 2 } })
  let threw = null
  w.on('contactBegin', e => { try { w.removeBody(e.a); w.removeBody(e.b) } catch (err) { threw = err } })
  try { stepN(w, 300) } catch (e) { return ['BAD', `step threw after removal inside a callback: ${e.message.slice(0, 60)}`] }
  if (threw) return ['BAD', `removeBody inside a contact callback threw: ${threw.message.slice(0, 60)}`]
  return allFinite(w) ? ['OK', 'removal during dispatch handled'] : ['BAD', 'non-finite']
})

probe('add-during-contact-event', 'lifetime', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 2 } })
  let n = 0, threw = null
  w.on('contactBegin', () => { if (n++ < 5) { try { w.addBody({ shape: { kind: 'circle', radius: 0.2 }, position: { x: n, y: 4 } }) } catch (e) { threw = e } } })
  try { stepN(w, 400) } catch (e) { return ['BAD', `step threw after addBody inside a callback: ${e.message.slice(0, 60)}`] }
  if (threw) return ['BAD', `addBody inside a contact callback threw: ${threw.message.slice(0, 60)}`]
  return allFinite(w) ? ['OK', `spawned ${n} bodies during dispatch`] : ['BAD', 'non-finite']
})

probe('unsubscribe-during-dispatch', 'lifetime', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 2 }, restitution: 0.6 })
  let hits = 0, threw = null
  const off = w.on('contactBegin', () => { hits++; try { off() } catch (e) { threw = e } })
  try { stepN(w, 400) } catch (e) { return ['BAD', `step threw: ${e.message.slice(0, 60)}`] }
  if (threw) return ['BAD', `unsubscribing inside dispatch threw: ${threw.message.slice(0, 60)}`]
  return hits === 1 ? ['OK', 'unsubscribe took effect immediately'] : ['WARN', `handler ran ${hits} times after unsubscribing on the first`]
})

probe('self-joint', 'lifetime', (core) => {
  const w = core.createWorld({ gravity: G10 })
  const a = w.addBody({ id: 'a', shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 0 } })
  try { w.addJoint({ kind: 'distance', a, b: a, length: 1 }) }
  catch (e) { return ['OK', `rejected self-joint: ${e.message.slice(0, 50)}`] }
  try { stepN(w, 120) } catch (e) { return ['BAD', `step threw with a self-joint: ${e.message.slice(0, 60)}`] }
  return allFinite(w) ? ['WARN', 'self-joint accepted, world stayed finite'] : ['BAD', 'self-joint produced non-finite state']
})

probe('joint-to-missing-body', 'lifetime', (core) => {
  const w = core.createWorld({ gravity: G10 })
  const a = w.addBody({ id: 'a', shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 0 } })
  try { w.addJoint({ kind: 'distance', a, b: 'nope', length: 1 }) }
  catch (e) { return ['OK', `rejected: ${e.message.slice(0, 50)}`] }
  try { stepN(w, 60) } catch (e) { return ['BAD', `step threw: ${e.message.slice(0, 60)}`] }
  return ['WARN', 'joint to a non-existent body accepted silently']
})

probe('rule-destroys-twice', 'lifetime', (core) => {
  // Two rules both destroying the same body on the same contact.
  const w = core.createWorld({ gravity: G10 })
  w.addBody({ id: 'pad', shape: { kind: 'box', width: 6, height: 0.5 }, position: { x: 0, y: -0.25 }, static: true, tags: ['pad'] })
  w.addBody({ id: 'ball', shape: { kind: 'circle', radius: 0.25 }, position: { x: 0, y: 3 }, tags: ['ball'] })
  w.addRule({ when: { event: 'contact', a: 'ball', b: 'pad' }, then: [{ do: 'destroy', target: 'a' }] })
  w.addRule({ when: { event: 'contact', a: 'ball', b: 'pad' }, then: [{ do: 'destroy', target: 'a' }, { do: 'applyImpulse', target: 'a', impulse: { x: 1, y: 1 } }] })
  try { stepN(w, 300) } catch (e) { return ['BAD', `double-destroy threw: ${e.message.slice(0, 60)}`] }
  return allFinite(w) && !w.getBody('ball') ? ['OK', 'double destroy handled'] : ['WARN', 'ball survived a destroy rule']
})

probe('rule-self-match', 'lifetime', (core) => {
  // A rule whose two tags are the same, on bodies carrying that tag: does a body match itself?
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  for (let i = 0; i < 3; i++) w.addBody({ id: `c${i}`, shape: { kind: 'circle', radius: 0.3 }, position: { x: i * 0.7 - 0.7, y: 1 + i }, tags: ['same'] })
  let fired = 0
  w.on('ruleFired', () => fired++)
  w.addRule({ when: { event: 'contact', a: 'same', b: 'same' }, then: [{ do: 'score', amount: 1 }] })
  try { stepN(w, 400) } catch (e) { return ['BAD', `threw: ${e.message.slice(0, 60)}`] }
  return ['OK', `fired ${fired} times, score ${w.score()}`]
})

probe('spawn-storm', 'lifetime', (core) => {
  // A rule that spawns a tagged body on contact with the same tag it spawns: unbounded growth.
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  w.addBody({ id: 'seed', shape: { kind: 'circle', radius: 0.2 }, position: { x: 0, y: 2 }, tags: ['seed'] })
  w.addBody({ id: 'pad', shape: { kind: 'box', width: 20, height: 0.4 }, position: { x: 0, y: 0.2 }, static: true, tags: ['pad'] })
  w.addRule({ when: { event: 'contact', a: 'seed', b: 'pad' }, then: [{ do: 'spawn', body: { shape: { kind: 'circle', radius: 0.2 }, position: { x: 0, y: 3 }, tags: ['seed'] }, at: 'contact' }] })
  const t0 = Date.now()
  let steps = 0
  try {
    // Bounded on purpose: with no spawn cap this is exponential and will hang any engine.
    while (steps < 600 && w.bodies().length < 400 && Date.now() - t0 < 4000) { w.step(); steps++ }
  } catch (e) { return ['BAD', `threw: ${e.message.slice(0, 60)}`] }
  const ms = Date.now() - t0, n = w.bodies().length
  if (!allFinite(w)) return ['BAD', 'non-finite']
  if (n >= 400) return ['WARN', `${n} bodies after only ${steps} steps (${ms} ms) — rules can spawn without bound`]
  return ['OK', `${n} bodies after ${steps} steps, ${ms} ms`]
})

// ───────────────────────── numeric hygiene ─────────────────────────

probe('angle-normalisation', 'numeric', (core) => {
  // Both blind judges found unnormalised angles in the UI. Does it start in the core?
  const w = core.createWorld({ gravity: { x: 0, y: 0 } })
  const id = w.addBody({ shape: { kind: 'box', width: 1, height: 0.2 }, position: { x: 0, y: 0 }, angularVelocity: 50 })
  stepN(w, 600)
  const a = w.getBody(id).angle
  return Math.abs(a) <= Math.PI + 1e-9
    ? ['OK', `angle wrapped to ${a.toFixed(3)} rad`]
    : ['WARN', `angle unbounded at ${a.toFixed(1)} rad (${(a * 180 / Math.PI).toFixed(0)}°) — UI must wrap it`]
})

probe('restitution-energy-at-1', 'numeric', (core) => {
  // Apex should not climb. Judge-b measured arm B gaining ~3% per bounce; check both.
  const w = core.createWorld({ gravity: G10, fixedTimeStep: 1 / 120 })
  ground(core, w, { friction: 0, restitution: 1 })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.25 }, position: { x: 0, y: 5 }, restitution: 1, friction: 0 })
  const apexes = []
  let prev = 5, rising = false
  for (let i = 0; i < 2400; i++) {
    w.step()
    const y = w.getBody(id).position.y
    if (y > prev) rising = true
    else if (rising) { apexes.push(prev); rising = false }
    prev = y
  }
  if (apexes.length < 3) return ['WARN', `only ${apexes.length} bounces observed`]
  const first = apexes[0], last = apexes[apexes.length - 1]
  const perBounce = ((last / first) ** (1 / (apexes.length - 1)) - 1) * 100
  if (perBounce > 0.5) return ['WARN', `apex CLIMBS ${perBounce.toFixed(2)}% per bounce (${first.toFixed(3)} → ${last.toFixed(3)} over ${apexes.length})`]
  return ['OK', `apex ${perBounce >= 0 ? '+' : ''}${perBounce.toFixed(2)}% per bounce over ${apexes.length} bounces`]
})

probe('clamped-restitution', 'numeric', (core) => {
  const w = core.createWorld({ gravity: G10, fixedTimeStep: 1 / 120 })
  ground(core, w, { friction: 0, restitution: 0 })
  const id = w.addBody({ shape: { kind: 'circle', radius: 0.25 }, position: { x: 0, y: 2 }, restitution: 5, friction: 0 })
  stepN(w, 900)
  const b = w.getBody(id)
  if (!bodyFinite(b)) return ['BAD', 'restitution 5 produced non-finite state']
  return b.position.y > 50 ? ['WARN', `restitution 5 not clamped — body reached y=${b.position.y.toFixed(1)}`]
    : ['OK', `restitution>1 contained (y=${b.position.y.toFixed(2)})`]
})

probe('negative-friction', 'numeric', (core) => {
  const ang = -25 * Math.PI / 180
  const w = core.createWorld({ gravity: G10 })
  w.addBody({ id: 'ramp', shape: { kind: 'box', width: 40, height: 0.5 }, position: { x: 0, y: 0 }, angle: ang, static: true, friction: -3, restitution: 0 })
  const t = { x: Math.cos(ang), y: Math.sin(ang) }, n = { x: -Math.sin(ang), y: Math.cos(ang) }
  const id = w.addBody({ shape: { kind: 'box', width: 0.5, height: 0.5 }, position: { x: t.x * -5 + n.x * 0.51, y: t.y * -5 + n.y * 0.51 }, angle: ang, friction: -3 })
  stepN(w, 300)
  const b = w.getBody(id)
  if (!bodyFinite(b)) return ['BAD', 'negative friction produced non-finite state']
  return vlen(b.velocity) > 200 ? ['WARN', `negative friction accelerated the body to ${vlen(b.velocity).toFixed(0)} m/s`]
    : ['OK', `contained (|v|=${vlen(b.velocity).toFixed(2)})`]
})

probe('tiny-and-huge-bodies', 'numeric', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w, { width: 2000 })
  w.addBody({ id: 'tiny', shape: { kind: 'circle', radius: 1e-4 }, position: { x: -2, y: 1 } })
  w.addBody({ id: 'huge', shape: { kind: 'box', width: 500, height: 500 }, position: { x: 200, y: 260 } })
  try { stepN(w, 400) } catch (e) { return ['BAD', `threw: ${e.message.slice(0, 60)}`] }
  const t = w.getBody('tiny'), h = w.getBody('huge')
  if ((t && !bodyFinite(t)) || (h && !bodyFinite(h)) || !allFinite(w)) return ['BAD', 'non-finite with extreme scales']
  return ['OK', `tiny y=${t?.position.y.toFixed(4)}, huge y=${h?.position.y.toFixed(2)}`]
})

probe('serialize-nonfinite', 'numeric', (core) => {
  const w = core.createWorld({ gravity: G10 })
  ground(core, w)
  w.addBody({ shape: { kind: 'circle', radius: 0.3 }, position: { x: 0, y: 2 } })
  stepN(w, 60)
  let json
  try { json = JSON.stringify(w.serialize()) } catch (e) { return ['BAD', `serialize produced unstringifiable output: ${e.message.slice(0, 50)}`] }
  if (/\bNaN\b|\bInfinity\b/.test(json)) return ['WARN', 'serialize emitted NaN/Infinity, which JSON.stringify turns into null']
  if (json.includes('null')) return ['WARN', 'serialized JSON contains null — likely a non-finite value coerced by JSON.stringify']
  return ['OK', `${(json.length / 1024).toFixed(1)} KB, no non-finite values`]
})

probe('insertion-order-independence', 'numeric', (core) => {
  // The same scene built in a different order should settle to the same arrangement. Not required
  // by the spec, but a large divergence means the solver is strongly order-dependent.
  const build = order => {
    const w = core.createWorld({ gravity: G10, seed: 1 })
    ground(core, w, { friction: 0.6 })
    const specs = Array.from({ length: 8 }, (_, i) => ({
      id: `b${i}`, shape: { kind: 'box', width: 0.6, height: 0.6 },
      position: { x: (i % 4) * 0.62 - 0.93, y: 0.4 + Math.floor(i / 4) * 0.62 }, friction: 0.6, restitution: 0
    }))
    for (const s of order === 'rev' ? [...specs].reverse() : specs) w.addBody(s)
    stepN(w, 600)
    return w
  }
  const a = build('fwd'), b = build('rev')
  const worst = Math.max(...a.bodies().filter(x => x.id !== 'ground').map(x => {
    const m = b.bodies().find(y => y.id === x.id)
    return m ? Math.hypot(x.position.x - m.position.x, x.position.y - m.position.y) : Infinity
  }))
  if (!finite(worst)) return ['BAD', 'bodies missing after reordering']
  return worst < 0.01 ? ['OK', `order-independent (max ${worst.toFixed(5)} m)`]
    : ['WARN', `settles differently by insertion order (max ${worst.toFixed(4)} m)`]
})

// ───────────────────────── runner ─────────────────────────

const MARK = { OK: '  ok ', WARN: 'WARN ', BAD: 'BAD  ' }
const table = {}
for (const arm of ARMS) {
  const name = arm.split('/').pop()
  const core = await loadCore(arm)
  table[name] = {}
  process.stdout.write(`\n━━━━━━━ ${name} ━━━━━━━\n`)
  for (const p of probes.filter(p => !ONLY || p.id === ONLY)) {
    let verdict, note
    try { [verdict, note] = await p.fn(core) }
    catch (e) { verdict = 'BAD'; note = `probe threw: ${e.message.slice(0, 80)}` }
    table[name][p.id] = verdict
    process.stderr.write(`${MARK[verdict]} ${p.area.padEnd(9)} ${p.id.padEnd(30)} ${note}\n`)
  }
  const bad = Object.values(table[name]).filter(v => v === 'BAD').length
  const warn = Object.values(table[name]).filter(v => v === 'WARN').length
  process.stdout.write(`\n${name}: ${probes.length - bad - warn} ok, ${warn} warn, ${bad} bad\n`)
}

process.stdout.write('\n\n━━━━━━━ comparison ━━━━━━━\n')
const names = Object.keys(table)
process.stdout.write('probe'.padEnd(32) + names.map(n => n.replace('sim-arm-', 'arm ').padEnd(14)).join('') + '\n')
for (const p of probes) {
  const row = names.map(n => table[n][p.id].padEnd(14)).join('')
  const vals = names.map(n => table[n][p.id])
  const differs = new Set(vals).size > 1
  process.stdout.write((differs ? '* ' : '  ') + p.id.padEnd(30) + row + '\n')
}
process.stdout.write('\n(* = the engines disagree; a row where all three agree is usually my expectation, not a bug)\n')
