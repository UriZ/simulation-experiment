// Shared helpers for the conformance suite. Kept dependency-free.
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

export async function loadCore (armDir) {
  const url = pathToFileURL(join(armDir, 'src/core/index.ts')).href
  return import(url)
}

export const G10 = { x: 0, y: -10 }           // round gravity, so analytic targets are exact

export function vlen (v) { return Math.hypot(v.x, v.y) }

/** A point on the upper surface of a static box of half-height hh, rotated by `angle`,
 *  centred at `center`, offset `along` metres up-slope, with `clearance` above the face. */
export function rampPoint (center, angle, hh, along, clearance) {
  const t = { x: Math.cos(angle), y: Math.sin(angle) }      // along-surface, downhill for angle<0
  const n = { x: -Math.sin(angle), y: Math.cos(angle) }     // surface normal
  return {
    x: center.x + t.x * along + n.x * (hh + clearance),
    y: center.y + t.y * along + n.y * (hh + clearance)
  }
}

/** Angle normalised to (-pi, pi]. Two angles 2*pi apart are the same orientation, and engines
 *  that store a transform as sin/cos (Box2D does) return the wrapped value after a round-trip. */
export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a))

/** Canonical, full-precision projection of world state, for identity comparisons. */
export function snapshot (world) {
  return JSON.stringify(world.bodies().map(b => [
    b.id, b.position.x, b.position.y, wrapAngle(b.angle), b.velocity.x, b.velocity.y, b.angularVelocity
  ]))
}

export function stepN (world, n) { for (let i = 0; i < n; i++) world.step() }

export function allFinite (world) {
  return world.bodies().every(b =>
    Number.isFinite(b.position.x) && Number.isFinite(b.position.y) &&
    Number.isFinite(b.angle) && Number.isFinite(b.velocity.x) &&
    Number.isFinite(b.velocity.y) && Number.isFinite(b.angularVelocity))
}

export function ground (core, world, { y = 0, width = 200, friction = 0.5 } = {}) {
  return world.addBody({
    id: 'ground', shape: { kind: 'box', width, height: 1 },
    position: { x: 0, y: y - 0.5 }, static: true, friction, restitution: 0
  })
}
