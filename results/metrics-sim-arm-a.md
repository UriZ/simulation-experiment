# Code metrics — sim-arm-a

## Size

| | files | non-blank LOC |
|---|---|---|
| core (src/core) | 14 | 3588 |
| app (src, non-core) | 11 | 2291 |
| tests | 12 | 2400 |

Scene files: 8/8

## Shape of the code

Largest source files:
```
     963 src/core/world.ts
     668 src/core/contact.ts
     624 src/ui/renderer.ts
     539 src/core/joints.ts
     384 src/ui/tools.ts
     375 src/core/collide.ts
     371 src/ui/app.ts
     349 src/main.ts
     280 src/core/types.ts
     238 src/ui/inspector.ts
```
Functions longer than 60 lines (crude brace-depth scan):
```
src/main.ts:32  315 lines  function boot(): void {
src/ui/inspector.ts:22  200 lines    rebuild(): void {
src/core/world.ts:800  100 lines    serialize(): Scene {
src/core/contact.ts:293  92 lines  export function prepareContacts(contacts: Contact[], invDt: number, wa
src/core/collide.ts:205  82 lines  export function collidePolygons(a: Shape, xa: Xf, b: Shape, xb: Xf): M
src/ui/tools.ts:112  81 lines      switch (app.tool) {
src/core/contact.ts:451  75 lines  function solveNormalBlock(c: Contact): void {
src/core/raycast.ts:30  70 lines    for (const b of bodies) {
src/core/fields.ts:36  68 lines    for (const f of fields) {
```

## Type safety and shortcuts

- explicit `any` annotations: 0
0
- `@ts-ignore` / `@ts-expect-error`: 0
0
- `as any` casts: 0
0
- TODO / FIXME / XXX / HACK: 0
0
- `not implemented` / `unimplemented` / `stub` mentions (incl. comments): 0
0

## Dependencies
```
runtime: (none)
dev:     jsdom, typescript, vite, vitest
scripts: dev, build, preview, test, test:watch, typecheck, scenes
```

## Build
```
build: OK
256K	/Users/urizonens/dev/sim-arm-a/dist
```
## Tests
```
npm test: PASS
 ✓ tests/joints.test.ts (8 tests) 384ms
 ✓ tests/fields-materials.test.ts (18 tests) 449ms
 ✓ tests/determinism.test.ts (8 tests) 1326ms
   ✓ determinism > two worlds from the same scene stay bit-identical 854ms
 ✓ tests/dynamics.test.ts (13 tests) 1839ms
   ✓ resting contacts > bounces off its real approach speed however fast the impact 1357ms
 ✓ tests/automation-contract.test.ts (16 tests) 1240ms
 ✓ tests/scenes.test.ts (11 tests) 5421ms
   ✓ benchmark scenes > every scene loads, steps and stays finite 1874ms
   ✓ benchmark scenes > 08 stress scene holds 300 bodies in the container 3311ms
stdout | tests/perf.test.ts > performance > steps 300 interacting bodies well inside the frame budget
300 bodies: median 7.55 ms, p95 13.90 ms

stdout | tests/perf.test.ts > performance > settles 300 bodies into a stable pile that comes to rest
after 20 s: 0/300 asleep, max speed 0.022, KE 5.46e-4 J

 ✓ tests/perf.test.ts (3 tests) 9026ms
   ✓ performance > steps 300 interacting bodies well inside the frame budget 2216ms
   ✓ performance > settles 300 bodies into a stable pile that comes to rest 6721ms

 Test Files  12 passed (12)
      Tests  117 passed (117)
   Start at  10:25:38
   Duration  10.33s (transform 1.57s, setup 0ms, collect 4.98s, tests 20.24s, environment 2.18s, prepare 3.08s)

```

## Git history
```
commits:       15
066931e 2026-12-04 Sharpen three STATUS wordings

 1 file changed, 7 insertions(+), 5 deletions(-)
7873f00 2026-12-04 Correct three stale figures in STATUS

 1 file changed, 7 insertions(+), 6 deletions(-)
e7055d3 2026-12-04 Refresh the measured performance figures after the physics fixes

 2 files changed, 5 insertions(+), 5 deletions(-)
787db44 2026-12-04 Regression test for restitution at high impact speed

 3 files changed, 38 insertions(+), 3 deletions(-)
66fade1 2026-12-04 Fast impacts bounce again: fatten broadphase AABBs and apply restitution after the solve

 8 files changed, 129 insertions(+), 41 deletions(-)
7679b94 2026-12-04 Make src/core loadable by plain Node, and say so in a test

 18 files changed, 97 insertions(+), 62 deletions(-)
ea1fd51 2026-12-04 One-way platforms: latch the pass-through, and keep events honest

 4 files changed, 89 insertions(+), 11 deletions(-)
f58883a 2026-12-04 README and STATUS; drop Math.hypot from the core

 8 files changed, 411 insertions(+), 18 deletions(-)
99f86f0 2026-12-04 Survive synthetic pointer events

 3 files changed, 112 insertions(+), 8 deletions(-)
b91d153 2026-12-04 UI tests: camera, hull, history, scene IO, and the full automation contract in jsdom

 7 files changed, 1029 insertions(+), 21 deletions(-)
6bed4cf 2026-12-04 Application: canvas viewport, tools, inspector, debug HUD, rules UI, test hook

 18 files changed, 3137 insertions(+), 7 deletions(-)
3320948 2026-12-04 Eight benchmark scenes plus behavioural tests for each

 11 files changed, 7596 insertions(+), 1 deletion(-)
3f46307 2026-12-04 Core: CCD, raycast, buoyancy, one-way/conveyor surfaces, exact scene round trip

 8 files changed, 1201 insertions(+), 3 deletions(-)
d5a940b 2026-12-04 Core simulation: shapes, narrowphase, block-solver contacts, joints, fields, rules

 24 files changed, 5644 insertions(+)
de4f03d 2026-12-04 spec

 1 file changed, 363 insertions(+)
```
