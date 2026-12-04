# Blind evaluation — 2D physics sandbox (`sim-arm-a`)

Driven with Playwright over 18 throwaway scripts; every claim below is backed by a numeric
readout or a named screenshot in
`/private/tmp/claude-501/-Users-urizonens-dev/7fcc3f3e-e514-4465-bd9e-5e15ed5f306a/scratchpad/judge-a/`.

Short version: this is the most physically correct toy physics engine I have driven. Nine
separate analytic checks matched closed-form theory to three or four digits. It is also
remarkably hard to break — nothing I did produced a NaN, an explosion, a tunnel or a crash.
The defects are concentrated in the presentation layer and in one solver-class failure
(Newton's cradle).

---

## 1. Rubric

| # | Criterion | Score | Evidence |
|---|---|---|---|
| 1 | Physical plausibility | **4** / 5 | Gravity is exactly −9.81; the 10°/25° boxes hold and the 40° box slides, matching the geometric-mean friction law to ~1% (predicted 2.20 m of travel in 5 s at μ=0.158, measured 2.23 m); a bouncing disc acquires the right spin and converges to rolling; a 1 m pendulum loses 0.18% of its energy in 13 s; a flung body traces a closed ellipse (r 7.69→17.67→back) and a sub-orbital release settles at exactly r=1.02 = star+planet radii. **Minus one for Newton's cradle, which stops being a cradle after three collisions (§2, B1).** |
| 2 | Stability under abuse | **4** / 5 | 60 rapid resets, then 40 rounds of reset+step+play+pause interleaved, left the stack at its exact initial coordinates at 60 fps; 5 s of violent shaking, pressing one box through another and holding for 4 s, dragging to the screen corner, x=1e12, mass 0 / −5, restitution 2, friction −3 — all survived, zero NaN. Minus one because a fast shake imparts unbounded velocity (145 m/s measured) and flings bodies into an unbounded void with no cull and no recovery (B2). |
| 3 | How the mouse grab feels | **4** / 5 | It is a genuine constraint — `joints` goes 0→1 on mousedown, the held box shoves its neighbours and topples the tower (`04b-yanked.png`), and a 19.8 kg steel ball hangs with 4 mm of sag. Pressing a box deep into another and holding gave velocity exactly 0.000 and zero penetration for 4 s. Minus one for no pick tolerance — grabbing a 0.22 m planet moving at 4.4 m/s missed every time — and for the stiffness that enables B2. |
| 4 | Interaction rules | **5** / 5 | `07-domino-rules` scored 0→315, exactly 10 + 5×21 + 100×2 from the four rule descriptors; the sensor rule destroyed the two dominoes that entered the goal and spawned confetti at the contact point, which expired on its 4 s lifetime (`09c-5s.png`). Score shows in both the HUD and the RULES header. |
| 5 | Discoverability without docs | **4** / 5 | Every tool is a labelled button with a tooltip carrying its hotkey, the hint bar restates the active tool's gesture, toasts confirm each action, and `?` opens a complete shortcut sheet (`12a-help.png`). Minus one for no "new/empty scene" (I had to delete 11 bodies one by one), an unexplained REWIND slider reading "—", and an unexplained "render px" stat. |
| 6 | Debug overlays | **3** / 5 | Contact dots land exactly on the manifold points I read out of the engine (±0.5, 0.499) with normals pointing +y (`11b-awake-contacts.png`); AABBs are correctly the fattened broadphase ones; cells, velocity, trails, joints, centres of mass all correct. Minus two for B3 (the Sleep tint toggle repaints *awake* bodies blue, destroying material colour) and B4 (contacts layer draws nothing while the HUD says 10 contacts). |
| 7 | Visual clarity | **4** / 5 | Dark theme, material colours, scale bar with px/m, dashed sensor outlines, selection ring with a COM dot, highly readable monospace HUD. Minus one: steel renders the same grey as static geometry, and nothing indicates a body has left the viewport (B5). |
| 8 | Performance feel | **5** / 5 | 303 bodies / 627 contacts held a locked 60 fps at 3.8–7.0 ms steps, and stayed at 60 fps while panning, zooming across the full 2→600 px/m range, and dragging a body up through the entire pile (`10f-pulled-out.png`). |
| 9 | Scene save/load fidelity | **4** / 5 | I built a six-body scene with the UI, saved it, reloaded the page, loaded it back, and diffed id / static / material / x / y / angle / friction / restitution / density / mass / shape for every body: **`IDENTICAL: true`**. Minus one for B6 (the file is named after the scene you last loaded, not what you built). |
| 10 | Is STATUS.md accurate? | **5** / 5 | Every number I spot-checked matched to the digit — see §5. It also pre-declares three limitations I found independently before reading it. |
| | **Total** | **42 / 50** | |

---

## 2. Bug log

### S2 — visibly wrong but survivable

**B1. Newton's cradle degenerates into noise after three collisions.** *(step 7)*
The first strike is textbook: ball0 arrives at 3.381 m/s, ball4 leaves at 3.373 m/s, the
middle three stay under 0.01 m/s. But the collision leaves balls 1–3 drifting at −0.11 m/s,
and it never recovers:

| t (s) | event | result |
|---|---|---|
| 0.85 | ball0 → row | ball4 leaves at 3.373 (99.8% transfer) ✓ |
| 2.60 | ball4 → row | ball0 gets −2.945, **ball1 gets −0.708, balls 2–3 get +0.3** |
| 4.25 | ball0 → row | ball3 gets 2.055 and ball4 2.007, **balls 1–2 get 0.5–0.7** |
| 5.0+ | — | all five swinging independently in the 0.1–1.0 m/s range |

By t=15.6 s all five hang nearly still in a clump (`07-05-newtons-cradle-b-15s.png`).
Expected: the end balls alternate for far longer. STATUS.md documents only that the scene
needs a 3 cm gap and calls the result "textbook" — true of the first strike only.

**B2. Shaking a grabbed body imparts unbounded velocity and permanently destroys the scene.** *(step 5)*
Grabbing the middle box of the stack and shaking the cursor at ~90 m/s for 5 s launched
**9 of the 10 boxes off the world**. Measured afterwards: positions from x=−407 to +120,
y down to −400, speeds reaching **145 m/s**, all still accelerating. There is no world
boundary, no out-of-bounds cull and no camera follow, so `bodies` stays at 11 forever and
the only recovery is Reset. `05a-shaking.png` shows one box left on the ground.
Expected: the mouse joint's force limit should cap the energy it can inject, and/or bodies
that leave the world should be culled or reported.

**B3. The "Sleep tint" toggle changes the colour of *awake* bodies.** *(step 11)*
With sleep tint **on**, awake wood boxes are the correct wood orange
(`11b-awake-contacts-sleeptint.png`, `asleep 0`). Turn sleep tint **off** and the identical
awake boxes turn saturated blue (`11b-awake-contacts.png`, `asleep 0`) — the material colour
is discarded entirely. Expected: a toggle named "Sleep tint" should only control how
*sleeping* bodies are rendered.

**B4. The contacts overlay draws nothing for sleeping bodies while the HUD reports them.** *(step 11)*
`11-contacts.png`: HUD says `contacts 10`, Contacts is ticked, and the canvas is bare.
The same scene two steps after load, with the same 10 contacts awake, draws them perfectly.
Expected: either draw them, or do not count them.

**B5. Bodies leave the viewport with no indication and the camera never follows.** *(steps 2, 8)*
In `01-projectile` the ball is off the right edge by t≈4 s and the canvas is empty
(`02b-midflight.png`) while the HUD cheerfully reports it is still simulating. Same in
`06-attractor` once a body is flung to r=17.7 m. Expected: an edge marker, an optional
follow mode, or at minimum a hint that `A` will refit.

**B6. Save names the file after the scene you last loaded, even when nothing from it remains.** *(step 12)*
I deleted all 11 bodies of `02-stack`, built a six-body scene, hit Save, and got
`02-stack.json` with `"name": "02-stack"` inside. There is no scene-name field anywhere in
the UI. Expected: a name field, or at least a neutral default like `scene.json` — as is, the
natural next step is to overwrite a stock benchmark scene.

### S3 — cosmetic / edge case

**B7. `angle (°)` in the inspector is never normalised.** It read `−6678.684` after shaking a
box (`05a-shaking.png`), `474.646` (`05f-pressing-hold.png`) and `1853.684`
(`10f-pulled-out.png`). Expected: wrapped to (−180, 180].

**B8. Console warning `The specified value "∞" cannot be parsed, or is out of range.`**
Fires every time a static body is selected or the `static` checkbox is ticked — the
inspector writes `Infinity` into a `type="number"` input. I collected 11 in one session.

**B9. Friction has no upper clamp.** `restitution` is correctly clamped to [0,1] (I typed 2,
got 1.000) and `mass` correctly rejects 0, −5 and 1e400. But `friction = 1e9` is accepted
verbatim and stored as 1000000000. Likewise `x = 1e12` is accepted and teleports the body a
trillion metres away.

**B10. Loading via `?scene=` behaves differently from loading via the menu.** A URL load
**auto-plays** (`isPaused: false`, 72 steps elapsed before I touched anything) while a cold
load and a menu load both start paused. The URL load also leaves `#scene-menu` showing
"— pick a scene —" instead of the scene that is on screen.

**B11. There is no way to start an empty scene.** Selecting "— pick a scene —" does nothing
(bodies stay at 11). The only route is selecting and deleting every body individually.

**B12. A single click with the Box or Circle tool creates a 0.05 m body.** No drag, no
preview, no undo prompt — easy to litter a scene with near-invisible 5 cm objects by
misclicking.

**B13. The radial field renders as a bare crosshair.** A field with `region.radius = 12` draws
nothing indicating its extent or strength (`13m-joint-field.png`), even with the Fields layer
on.

**B14. Steel renders in the same grey as static geometry.** In `12j-reloaded.png` the steel
circle and the static ground/ramp are indistinguishable by colour.

### Things I tried to break that did not break

Worth stating plainly, because the hardening here is unusually good:

- 60 consecutive resets while running → stack back at its exact initial coordinates, 60 fps.
- 40 rounds of reset+step+play+pause interleaved → clean, 11 bodies, correct positions.
- `mass = 0`, `mass = −5`, `mass = 1e400` → all rejected, field snaps back to 0.350.
- `restitution = 2` → clamped to 1.000.  `friction = −3` → clamped to 0.
- Pressing a box deep inside another and holding 4 s → settled to velocity **exactly 0.000**,
  stable contact count, zero penetration, zero jitter.
- Dragging a body out of a 300-body pile → 60 fps throughout, pile closed behind it, max
  speed 0.37 m/s after release.
- Zoom clamped to 2–600 px/m; `A` with a body at x=1e12 clamps to 6 px/m and keeps rendering.
- Undo/redo of polygon + joint + field: 3 back and 3 forward restored exactly.
- Speed control: 0.25× advanced 0.50 s of sim in 2.0 s wall; 2× advanced 4.03 s.
- Rewind slider: 30 frames, scrubbing to 0 restored positions correctly.

---

## 3. Console

Across all 18 driver sessions — every scene, every tool, every overlay, the save/load round
trip, and all the abuse in §2 — the complete set of messages was:

| Message | Count | Trigger |
|---|---|---|
| `[console.debug] [vite] connecting...` / `[vite] connected.` | every page load | Vite HMR client; dev-only, benign |
| `[console.warning] The specified value "∞" cannot be parsed, or is out of range.` | 11 in one session | Selecting a static body, or ticking `static` — the inspector writes `Infinity` into a `type="number"` input (B8) |

**Zero `pageerror` events. Zero `console.error`. Zero failed network requests.** That is a
genuinely clean result for this much abuse.

---

## 4. The two things I would fix first

**1. Clamp the mouse joint's energy injection, and deal with bodies that leave the world (B2).**
This is the only defect that destroys state a user cannot recover from. A child shaking a box
— the single most likely thing anyone does with a physics sandbox in the first thirty seconds
— empties the scene permanently. Everything else in the app is recoverable; this is not. The
fix is small: a real force cap on the mouse joint plus either a world AABB or a cull of bodies
past some distance (with a HUD count so they are not silently lost).

**2. Fix the Sleep tint toggle and the contacts overlay (B3, B4).**
The debug layers are the feature that makes the engine's correctness legible, and two of the
nine actively mislead. B3 makes every body change colour for a reason unrelated to the toggle's
name, which will send someone hunting for a material bug that does not exist. B4 makes the
canvas disagree with the HUD on the same number in the same frame. Both are presentation-layer
fixes on an engine that is already right — high value per line changed.

---

## 5. Was anything claimed that is not true?

**No false claim found.** I checked the most falsifiable numbers in STATUS.md and every one
matched:

| Claim | Measured |
|---|---|
| §6 — "10° moves 0.4 mm, 25° settles 26 mm and sleeps, 40° slides 8.47 m to the bottom" | 0.4 mm, 26.3 mm (asleep ✓), 8.4664 m — over exactly 600 fixed steps |
| §6 — "the balls sit 3 cm apart" | gaps `[0.03, 0.03, 0.03]` m |
| §6 — "the raised ball stops dead (0.04 m/s residual) … the far ball swings out 1.60 m" | residual 0.010 m/s; swing 1.595 m |
| §4 SHOULD — "after 10 s the boxes are within 0.05 m in x, within 0.05 rad of upright, asleep, and the top of the stack has lost 14 mm to contact slop" | max \|dx\| = 0.00000 m, max \|angle\| = 0.00000 rad, 10/10 asleep, top sag 14.09 mm |
| "`npm test` → 117 tests, 12 files, all passing" | `Test Files 12 passed (12) / Tests 117 passed (117)` |
| §5 — "300 dynamic bodies (609 contacts) hold 15.9 ms frames with 4.7 ms steps" | 303 bodies, 624–627 contacts, locked 60 fps, 3.8–7.0 ms steps |
| §2 — "Coulomb friction … mixed geometrically (`sqrt(fa·fb)`)" | box10 at μ=0.05 on stone μ=0.5 → √(0.025)=0.158 → predicted a = 0.177 m/s², Δx = 2.20 m in 5 s; measured v = 0.89 m/s, Δx = 2.23 m |
| §5 — "`?scene=<path>`… or `?scene=02-stack`" | both forms load correctly |

Two statements I would call **misleading framing rather than untrue**:

> §6, on `05-newtons-cradle`: "With clearance wider than that margin the impulse travels pair
> by pair across steps and **the result is textbook**"

Every number in that sentence is correct, and the test behind it asserts exactly those
numbers — but all of them describe the *first* strike. The sentence reads as a claim about the
scene, and the scene is not textbook: it is a clump of five co-swinging balls by t≈5 s (B1).
The "Known limitations" section would be more honest saying the cradle survives one exchange.

> README, on the grab: "The drag is a **soft force-limited constraint**"

I measured 4 mm of sag holding a 19.8 kg steel ball and 1 mm holding a 0.35 kg box, and I got a
body to 145 m/s by shaking the cursor. Functionally this is a near-rigid, effectively
unlimited constraint. "Soft" and "force-limited" set an expectation the behaviour does not
meet (B2).

---

## Closing

The simulation core is excellent and I could not find a way to make it produce a wrong number.
The honesty of STATUS.md is unusual — it volunteers three limitations (pile never formally
sleeps, rolling never stops, cradle needs a gap) that I had independently measured before
opening the file. What lets it down is a thin layer of polish bugs around the edges: a
mislabelled overlay toggle, an overlay that silently disagrees with its own HUD, a save path
that will cheerfully overwrite a benchmark scene, and one unrecoverable state a casual user
will hit in the first minute.
