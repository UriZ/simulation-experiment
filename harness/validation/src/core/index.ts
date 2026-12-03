/**
 * SPEC §2 API implemented on top of planck-js (a Box2D port).
 *
 * This exists only to validate the conformance suite. Box2D was written by people who have
 * never seen these tests, so a check that fails here is far more likely to be a bad check than
 * a bad engine — which is exactly the false-negative signal the suite was missing.
 *
 * The rigid-body physics (contacts, friction, restitution, joints, warm starting, sleeping)
 * is entirely planck's. Only the thin layer the spec adds on top — fields, rules, sensors as
 * specified, serialisation — is mine, and those are the low-risk checks.
 */
import * as pl from 'planck'

type Vec2 = { x: number; y: number }
const V = (v: Vec2) => pl.Vec2(v.x, v.y)
const v2 = (p: { x: number; y: number }): Vec2 => ({ x: p.x, y: p.y })

interface Rec {
  id: string
  body: pl.Body
  desc: any
  tags: string[]
  sensor: boolean
}

export function createWorld (options: any = {}) {
  const gravity = options.gravity ?? { x: 0, y: -9.81 }
  const fixedTimeStep = options.fixedTimeStep ?? 1 / 60
  const world = new pl.World({ gravity: V(gravity) })

  const recs: Rec[] = []                 // insertion order == bodies() order
  const byId = new Map<string, Rec>()
  const fields: any[] = []
  const joints: { id: string; desc: any; joint: pl.Joint }[] = []
  const rules: { id: string; desc: any; acc: number }[] = []
  const listeners = new Map<string, Set<Function>>()
  let materials: Record<string, any> = {}
  let nextId = 0, nextHandle = 0, score = 0, steps = 0, stepTimeMs = 0, time = 0
  let anchorBody: pl.Body | null = null
  const pendingRemoval: string[] = []
  const pendingSpawn: any[] = []

  const emit = (type: string, e: any) => {
    for (const cb of listeners.get(type) ?? []) cb({ type, ...e })
  }
  const getAnchorBody = () => (anchorBody ??= world.createBody())

  function shapeOf (s: any) {
    if (s.kind === 'circle') return new pl.Circle(s.radius)
    if (s.kind === 'box') return new pl.Box(s.width / 2, s.height / 2)
    if (s.kind === 'polygon') return new pl.Polygon(s.points.map(V))
    throw new Error(`unknown shape ${s.kind}`)
  }

  function addBody (desc: any): string {
    const id = desc.id ?? `b${nextId++}`
    const mat = desc.material ? materials[desc.material] ?? {} : {}
    const body = world.createBody({
      type: desc.static ? 'static' : 'dynamic',
      position: V(desc.position),
      angle: desc.angle ?? 0,
      linearVelocity: V(desc.velocity ?? { x: 0, y: 0 }),
      angularVelocity: desc.angularVelocity ?? 0
    })
    body.createFixture({
      shape: shapeOf(desc.shape),
      density: desc.density ?? mat.density ?? 1,
      friction: desc.friction ?? mat.friction ?? 0.3,
      restitution: desc.restitution ?? mat.restitution ?? 0.2,
      isSensor: !!desc.sensor
    })
    const rec: Rec = { id, body, desc: { ...desc, id }, tags: desc.tags ?? [], sensor: !!desc.sensor }
    body.setUserData(rec)
    recs.push(rec); byId.set(id, rec)
    emit('bodyAdded', { a: id })
    return id
  }

  function removeBody (id: string) {
    const r = byId.get(id)
    if (!r) return
    world.destroyBody(r.body)
    recs.splice(recs.indexOf(r), 1); byId.delete(id)
    emit('bodyRemoved', { a: id })
  }

  const state = (r: Rec) => ({
    id: r.id,
    position: v2(r.body.getPosition()),
    angle: r.body.getAngle(),
    velocity: v2(r.body.getLinearVelocity()),
    angularVelocity: r.body.getAngularVelocity(),
    mass: r.body.isStatic() ? Infinity : r.body.getMass(),
    inertia: r.body.isStatic() ? Infinity : r.body.getInertia(),
    asleep: !r.body.isAwake(),
    tags: r.tags
  })

  // ── rules ───────────────────────────────────────────────────────────────
  function act (rule: any, a: Rec | null, b: Rec | null, point: Vec2 | null) {
    emit('ruleFired', { ruleId: rule.id, a: a?.id, b: b?.id })
    const pick = (t: string) => (t === 'a' ? a : b)
    for (const action of rule.then ?? []) {
      const target = action.target ? pick(action.target) : null
      switch (action.do) {
        case 'destroy': if (target) pendingRemoval.push(target.id); break
        case 'spawn': {
          const at = action.at === 'contact' ? point : action.at === 'b' ? (b && v2(b.body.getPosition())) : (a && v2(a.body.getPosition()))
          pendingSpawn.push({ ...action.body, position: at ?? action.body.position })
          break
        }
        case 'applyImpulse':
          if (target && !target.body.isStatic()) target.body.applyLinearImpulse(V(action.impulse), target.body.getWorldCenter(), true)
          break
        case 'setMaterial': {
          const m = materials[action.material]
          if (target && m) for (let f = target.body.getFixtureList(); f; f = f.getNext()) {
            if (m.friction !== undefined) f.setFriction(m.friction)
            if (m.restitution !== undefined) f.setRestitution(m.restitution)
          }
          break
        }
        case 'score': score += action.amount; break
        case 'emit': emit('emit', { name: action.name, a: a?.id, b: b?.id }); break
      }
    }
  }

  function matchRules (kind: 'contact' | 'sensor', a: Rec, b: Rec, point: Vec2 | null) {
    for (const r of rules) {
      const w = r.desc.when
      if (w.event !== kind) continue
      if (a.tags.includes(w.a) && b.tags.includes(w.b)) act(r.desc, a, b, point)
      else if (b.tags.includes(w.a) && a.tags.includes(w.b)) act(r.desc, b, a, point)
    }
  }

  // ── contact plumbing ────────────────────────────────────────────────────
  const contactInfo = (c: pl.Contact) => {
    const ra = c.getFixtureA().getBody().getUserData() as Rec
    const rb = c.getFixtureB().getBody().getUserData() as Rec
    const sensor = c.getFixtureA().isSensor() || c.getFixtureB().isSensor()
    let point: Vec2 | null = null, normal: Vec2 | null = null
    try {
      const wm = c.getWorldManifold(null) as any
      if (wm) { normal = v2(wm.normal); point = wm.points?.[0] ? v2(wm.points[0]) : null }
    } catch { /* sensors have no manifold */ }
    return { ra, rb, sensor, point, normal }
  }

  world.on('begin-contact', (c: pl.Contact) => {
    const { ra, rb, sensor, point, normal } = contactInfo(c)
    if (!ra || !rb) return
    if (sensor) {
      const s = ra.sensor ? ra : rb, o = ra.sensor ? rb : ra
      emit('sensorEnter', { a: s.id, b: o.id })
      matchRules('sensor', s, o, point)
    } else {
      emit('contactBegin', { a: ra.id, b: rb.id, point, normal })
      matchRules('contact', ra, rb, point)
    }
  })

  world.on('end-contact', (c: pl.Contact) => {
    const { ra, rb, sensor } = contactInfo(c)
    if (!ra || !rb) return
    if (sensor) {
      const s = ra.sensor ? ra : rb, o = ra.sensor ? rb : ra
      emit('sensorExit', { a: s.id, b: o.id })
    } else emit('contactEnd', { a: ra.id, b: rb.id })
  })

  // ── fields ──────────────────────────────────────────────────────────────
  const inRegion = (p: Vec2, region: any) => {
    if (!region || region.kind === 'all') return true
    if (region.kind === 'aabb') return p.x >= region.min.x && p.x <= region.max.x && p.y >= region.min.y && p.y <= region.max.y
    if (region.kind === 'circle') return Math.hypot(p.x - region.center.x, p.y - region.center.y) <= region.radius
    return true
  }

  function applyFields (dt: number) {
    for (const f of fields) {
      for (const r of recs) {
        const b = r.body
        if (b.isStatic()) continue
        const p = v2(b.getPosition())
        if (!inRegion(p, f.region)) continue
        const m = b.getMass()
        if (f.kind === 'uniform') {
          b.applyForceToCenter(pl.Vec2(f.force.x * m, f.force.y * m), true)
        } else if (f.kind === 'radial') {
          const dx = f.center.x - p.x, dy = f.center.y - p.y
          const d = Math.hypot(dx, dy) || 1e-9
          let a = f.strength
          if (f.falloff === 'linear') a = f.strength / Math.max(d, 0.1)
          else if (f.falloff === 'inverseSquare') a = f.strength / Math.max(d * d, 0.01)
          b.applyForceToCenter(pl.Vec2((dx / d) * a * m, (dy / d) * a * m), true)
        } else if (f.kind === 'drag') {
          const v = b.getLinearVelocity()
          b.applyForceToCenter(pl.Vec2(-f.linear * v.x * m, -f.linear * v.y * m), true)
          if (f.angular) b.applyTorque(-f.angular * b.getAngularVelocity() * b.getInertia(), true)
        }
      }
    }
  }

  // ── step ────────────────────────────────────────────────────────────────
  function one (dt: number) {
    applyFields(dt)
    world.step(dt, 8, 3)
    steps++; time += dt
    for (const r of rules) {
      if (r.desc.when.event !== 'interval') continue
      r.acc += dt
      while (r.acc >= r.desc.when.everySeconds) { r.acc -= r.desc.when.everySeconds; act(r.desc, null, null, null) }
    }
    while (pendingRemoval.length) removeBody(pendingRemoval.shift()!)
    while (pendingSpawn.length) addBody(pendingSpawn.shift()!)
  }

  const w: any = {
    addBody, removeBody,
    getBody: (id: string) => { const r = byId.get(id); return r ? state(r) : undefined },
    bodies: () => recs.map(state),
    addField (d: any) { const id = `f${nextHandle++}`; fields.push({ ...d, __id: id }); return id },
    addJoint (d: any) {
      const id = `j${nextHandle++}`
      const A = byId.get(d.a)!.body
      const B = d.b ? byId.get(d.b)!.body : getAnchorBody()
      const anchorA = d.anchorA ? V(d.anchorA) : A.getPosition()
      const anchorB = d.anchorB ? V(d.anchorB) : B.getPosition()
      let joint: pl.Joint
      if (d.kind === 'distance') {
        joint = world.createJoint(new pl.DistanceJoint({
          frequencyHz: d.stiffness ?? 0, dampingRatio: d.damping ?? 0,
          length: d.length
        }, A, B, anchorA, anchorB))!
      } else if (d.kind === 'revolute') {
        joint = world.createJoint(new pl.RevoluteJoint({
          enableMotor: d.motorSpeed !== undefined, motorSpeed: d.motorSpeed ?? 0,
          maxMotorTorque: d.maxMotorTorque ?? 0,
          enableLimit: !!d.limits, lowerAngle: d.limits?.[0] ?? 0, upperAngle: d.limits?.[1] ?? 0
        // planck drives bodyB relative to bodyA; the spec defines motorSpeed as `a` relative
        // to `b`, so the bodies go in the other order.
        }, B, A, V(d.anchor)))!
      } else throw new Error(`unknown joint ${d.kind}`)
      joints.push({ id, desc: d, joint })
      return id
    },
    addRule (d: any) { const id = d.id ?? `r${nextHandle++}`; rules.push({ id, desc: { ...d, id }, acc: 0 }); return id },
    remove (handle: string) {
      let i = fields.findIndex(f => f.__id === handle); if (i >= 0) return void fields.splice(i, 1)
      i = joints.findIndex(j => j.id === handle); if (i >= 0) { world.destroyJoint(joints[i].joint); return void joints.splice(i, 1) }
      i = rules.findIndex(r => r.id === handle); if (i >= 0) return void rules.splice(i, 1)
    },
    step (dt?: number) {
      const t0 = Date.now()
      if (dt === undefined) one(fixedTimeStep)
      else { let left = dt; while (left >= fixedTimeStep - 1e-12) { one(fixedTimeStep); left -= fixedTimeStep } }
      stepTimeMs = Date.now() - t0
    },
    on (event: string, cb: Function) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event)!.add(cb)
      return () => listeners.get(event)!.delete(cb)
    },
    score: () => score,
    stats: () => ({ bodyCount: recs.length, contactCount: world.getContactCount(), steps, stepTimeMs }),
    serialize () {
      return {
        version: 1, name: 'serialized',
        world: { gravity: v2(world.getGravity()), fixedTimeStep, seed: options.seed ?? 0 },
        materials: { ...materials },
        score,
        bodies: recs.map(r => {
          const s = state(r)
          const f = r.body.getFixtureList()!
          return {
            ...r.desc, id: r.id, position: s.position, angle: s.angle,
            velocity: s.velocity, angularVelocity: s.angularVelocity,
            density: f.getDensity(), friction: f.getFriction(), restitution: f.getRestitution(),
            asleep: s.asleep
          }
        }),
        fields: fields.map(({ __id, ...rest }) => rest),
        joints: joints.map(j => j.desc),
        rules: rules.map(r => r.desc)
      }
    },
    // Debug hooks for the lab's scene inspector. Not part of SPEC §2 — the adapter is not an arm.
    __shape: (id: string) => byId.get(id)?.desc.shape,
    __joints: () => joints.map(j => j.desc),
    __isSensor: (id: string) => !!byId.get(id)?.sensor,
    __setMaterials (m: any) { materials = m ?? {} },
    __setScore (s: number) { score = s }
  }
  return w
}

export function loadScene (scene: any, options: any = {}) {
  const w = createWorld({ ...(scene.world ?? {}), ...options })
  w.__setMaterials(scene.materials)
  for (const b of scene.bodies ?? []) {
    const id = w.addBody(b)
    if (b.asleep) { /* planck re-sleeps on its own once the body settles */ }
  }
  for (const f of scene.fields ?? []) w.addField(f)
  for (const j of scene.joints ?? []) w.addJoint(j)
  for (const r of scene.rules ?? []) w.addRule(r)
  if (typeof scene.score === 'number') w.__setScore(scene.score)
  return w
}
