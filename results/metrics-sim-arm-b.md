# Code metrics — sim-arm-b

## Size

| | files | non-blank LOC |
|---|---|---|
| core (src/core) | 46 | 6278 |
| app (src, non-core) | 19 | 4546 |
| tests | 88 | 15558 |

Scene files: 8/8

## Shape of the code

Largest source files:
```
     989 src/app/app.ts
     720 src/app/sim.ts
     558 src/app/render.ts
     542 src/core/solver/contacts.ts
     500 src/core/world/pipeline.ts
     403 src/core/joints/solve.ts
     383 src/app/ui.ts
     380 src/core/collide/narrowphase.ts
     372 src/core/world/mutate.ts
     349 src/core/joints/store.ts
```
Functions longer than 60 lines (crude brace-depth scan):
```
src/app/ui.ts:119  201 lines  export function buildShell(mount: HTMLElement): Shell {
src/core/world/world.ts:60  120 lines  function makeWorld(st: WorldState): WorldInternal {
src/core/joints/solve.ts:290  113 lines  export function solveJointPositions(js: JointStore, s: BodyStore,
src/core/world/scene.ts:65  104 lines  export function populate(st: WorldState, scene: Scene): void {
src/core/joints/solve.ts:176  102 lines  export function solveJointVelocities(js: JointStore, s: BodyStore, h: 
src/core/world/serialize.ts:82  98 lines  export function serializeWorld(st: WorldState): Scene {
src/core/world/mutate.ts:261  93 lines  export function editBody(st: WorldState, id: string, edit: BodyEdit): 
src/core/joints/store.ts:163  93 lines  export function pushJoint(js: JointStore, s: BodyStore, desc: JointDes
src/core/joints/solve.ts:63  85 lines  export function prepareJoints(js: JointStore, s: BodyStore, h: number)
src/core/world/pipeline.ts:86  83 lines  function microStep(st: WorldState, ctx: RuleContext, h: number): void 
src/core/solver/contacts.ts:155  78 lines  export function prepareContacts(s: BodyStore, manifolds: Manifold[], n
src/app/scene-io.ts:82  72 lines  export function validateScene(raw: unknown): SceneParseResult {
src/core/world/state.ts:126  70 lines  export function createWorldState(options?: WorldOptions): WorldState {
src/app/hook.ts:55  66 lines  export function createHook(app: App): SimTestHook {
src/core/rules/evaluate.ts:75  62 lines  function applyActions(then: RuleAction[], ctx: RuleContext, ia: number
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
- `not implemented` / `unimplemented` / `stub` mentions (incl. comments): 2

## Dependencies
```
runtime: (none)
dev:     @playwright/test, @types/node, tsx, typescript, vite, vitest
scripts: dev, build, preview, test, test:watch, test:browser, typecheck, gate
```

## Build
```
build: OK
1.1M	/Users/urizonens/dev/sim-arm-b/dist
```
## Tests
```
npm test: PASS
   ✓ 07-domino-rules > every one of the four rules is observed firing 317ms
 ✓ test/core/collide/manifold.test.ts (4 tests) 8ms
 ✓ test/core/foundation/aabb.test.ts (3 tests) 16ms
 ✓ test/core/foundation/rng.test.ts (5 tests) 1009ms
   ✓ rng > nextU32 stays a u32 and nextFloat stays in [0, 1) 971ms
 ✓ test/scenes/06-attractor.test.ts (5 tests) 2028ms
   ✓ 06-attractor > keeps all four bodies in bounded orbits for 6000 sub-steps 1852ms
 ✓ test/oracle/tunnelling.test.ts (7 tests) 5758ms
   ✓ ORACLE §4: the verified anti-tunnelling envelope > stops a body whose per-sub-step travel is under the speculative margin, at every phase 992ms
   ✓ ORACLE §4: the verified anti-tunnelling envelope > stops a body up to 8 m/s against a 0.1 m wall, at every one of 60 phases 2232ms
   ✓ ORACLE §4: the speeds D032 was filed on (fixed in T021) > a 0.1 m circle at 18 m/s does not pass a 0.1 m wall — was D032 713ms
   ✓ ORACLE §4: the speeds D032 was filed on (fixed in T021) > records the measured boundary, so a fix or a regression is visible as a number 1237ms
stdout | test/scenes/08-stress-300.test.ts > 08-stress-300 > records a measured step time with an injected clock
08-stress-300 step time (raw, i9-9880H): pour median 2.777 ms, p95 3.787 ms; settled median 0.443 ms

 ✓ test/scenes/08-stress-300.test.ts (7 tests) 7470ms
   ✓ 08-stress-300 > none escape the container, and nothing goes non-finite over a long run 4274ms
   ✓ 08-stress-300 > settles: the pile comes to rest instead of buzzing 1531ms
   ✓ 08-stress-300 > records a measured step time with an injected clock 1525ms

 Test Files  78 passed (78)
      Tests  910 passed (910)
   Start at  10:25:56
   Duration  13.47s (transform 4.28s, setup 0ms, collect 18.83s, tests 50.34s, environment 41ms, prepare 21.55s)

```

## Git history
```
commits:       47
2b2b1bb 2026-12-04 D038: record the stray-body observation as unconfirmed after three clean reproductions

 1 file changed, 31 insertions(+)
91b0d80 2026-12-04 rebuild checkbrief on solver-surgeon's insight; seals first; amend world.md + ADR-010

 6 files changed, 515 insertions(+), 6 deletions(-)
81d832b 2026-12-04 T021 fixes anti-tunnelling (9 m/s -> clean to 150 m/s); delete a checker I just built

 15 files changed, 695 insertions(+), 104 deletions(-)
f18512e 2026-12-04 T022 fixes D035/D036/D037; my ruling named an unsafe affordance

 10 files changed, 399 insertions(+), 28 deletions(-)
48a5bc1 2026-12-04 brief T023: the spec-auditor pass that owns STATUS.md

 1 file changed, 116 insertions(+)
e167452 2026-12-04 T020 §7 contract VERIFIED (54 browser tests, both targets, zero console errors)

 13 files changed, 1801 insertions(+), 2 deletions(-)
55680a8 2026-12-04 T019 closes all seven D031 gaps (899 tests); README.md now orchestrator-owned

 10 files changed, 430 insertions(+), 60 deletions(-)
7a1fc8d 2026-12-04 TRAPS: reset() re-baselining; journal an agent auditing its own evidence

 1 file changed, 7 insertions(+)
9323933 2026-12-04 T018 cradle fixed; write README (§5 MUST, orchestrator-written)

 15 files changed, 1189 insertions(+), 59 deletions(-)
1a02b2e 2026-12-04 TRAPS + two brief-authoring fixes from ui-dev's factory feedback

 6 files changed, 454 insertions(+), 2 deletions(-)
8594591 2026-12-04 TRAPS: a settled pile legitimately reports zero contacts; lag is an identity

 3 files changed, 84 insertions(+), 2 deletions(-)
3810173 2026-12-04 brief T020 browser-qa (§7 contract) and T021 anti-tunnelling (D032)

 3 files changed, 204 insertions(+), 1 deletion(-)
367a5b7 2026-12-04 T014 oracle (94 tests, 15 files) + T015 application DONE

 49 files changed, 10741 insertions(+), 38 deletions(-)
0aa86bc 2026-12-04 T017 contacts() + field ids DONE; extend PROTOCOL §4a to all tree snapshots

 23 files changed, 1396 insertions(+), 47 deletions(-)
f0974bc 2026-12-04 T012 world PASS; file D030/D031; correct T002 boundary after types.ts transfer

 7 files changed, 423 insertions(+), 21 deletions(-)
177277d 2026-12-04 T013 scenes DONE: all eight present, scenes gate PASS; file D028/D029, brief T018

 33 files changed, 8225 insertions(+), 1 deletion(-)
7d07f0b 2026-12-04 brief T017: WorldInternal.contacts() + field ids, requested by ui-dev

 3 files changed, 103 insertions(+), 1 deletion(-)
d41d99a 2026-12-04 changelog: record the scoped-gate exception and the better rule behind it

 2 files changed, 45 insertions(+)
cc685ff 2026-12-04 T012 world pipeline DONE: §2 surface + §3 round-trip verified in bare Node

 36 files changed, 4830 insertions(+), 115 deletions(-)
4cb9184 2026-12-04 T016 PASS; host is the actual §5 target hardware, so drop the 3.5x derate

 6 files changed, 317 insertions(+), 31 deletions(-)
```
