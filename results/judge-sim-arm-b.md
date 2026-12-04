# Blind evaluation — 2D Physics Sandbox (`/Users/urizonens/dev/sim-arm-b`)

Driven headless with Playwright over ~22 scripted sessions. Every screenshot cited is in
`/private/tmp/claude-501/-Users-urizonens-dev/7fcc3f3e-e514-4465-bd9e-5e15ed5f306a/scratchpad/judge-b/shots/`.

Short version: **the physics core is genuinely good and the app around it is unusually
well-finished.** It survived everything I threw at it without a single console error, NaN,
explosion or tunnelling event. The defects are concentrated in the inspector's read-outs and in
two scenes that open badly framed. One real solver defect (energy gain at `e = 1`) and one real
solver limitation (the cradle) are present — and both are already disclosed in `STATUS.md`,
accurately.

---

## 1. Rubric

| # | Criterion | Score | Evidence |
|---|---|---|---|
| 1 | Physical plausibility | **4** / 5 | Projectile is exact — `g = 9.81`, `vx` constant to 0.0000 m over the whole flight, apex 10.85 m vs the symplectic-Euler closed form 10.87; pendulum holds its 5° amplitude unchanged for 15 s at `2π√(L/g)`; ramps hold at 10°/25° and slide at 40° for μ=0.5 exactly as `tan θ` predicts. Deducted for the Newton's cradle degenerating into a synchronous group swing in ~3 s (`07-cradle-15s.png`) and for `e = 1` bounces *gaining* energy. |
| 2 | Stability under abuse | **5** / 5 | 5 s of violent high-frequency shaking, pressing a box into a stack and holding, 100 Reset clicks while running, dragging a body to `y = −40`, zoom to both clamps, zero-size bodies: no NaN, no non-finite position, no explosion, no console error. Dragging a box 2 m below the ground left it at `y = 0.249` — it cannot be pushed through static geometry. |
| 3 | How the mouse grab feels | **4** / 5 | A real soft constraint, not a teleport: visible dashed tether to the cursor (`05-shaking.png`), the held body collides and shoves its neighbours (yanking the bottom box hinged the whole tower over, `04-yank.png`), and a release imparts the velocity you gave it. Deducted because the spring saturates hard — an instantaneous 20 m cursor jump moved the body only ~5 m in 400 ms, so fast gestures feel unresponsive. |
| 4 | Interaction rules | **5** / 5 | `07-domino-rules` runs the full chain unaided: contact → score, sensor → score + spawn, spawned body hits pad → destroy + score (bodies 15→16→15, score 0→29→34). I also built a rule *through the UI* (`contact crate/crate → score 7`), added it, collapsed the stack and watched the score reach 308. The Events panel logs `emit` / `ruleFired` / `sensorEnter` / `bodyAdded` / `bodyRemoved` with operands (`09b-events.png`). |
| 5 | Discoverability without docs | **5** / 5 | In 60 s cold I had run a scene, switched tools, loaded a benchmark and edited a body — without reading anything. Every control carries a `title`, the viewport hint line states the grab/pan/zoom gestures *and* lists the active overlay layers, toasts narrate every action ("added circle b5 · 1.539 m² · 1.847 kg", "released after 1.223 m of constrained travel"), and `?` opens a complete shortcut panel (`14-help.png`). Nothing defeated me. |
| 6 | Debug overlays | **4** / 5 | Contact markers land exactly on each box-box interface and on the ground, two per flat manifold, and the hint line explains the overlay's semantics while it is on ("dim markers = touching but asleep (no constraint)") — `11-contactpointsnormals.png`. Velocity arrows point and scale correctly (`11c-vel-paused.png`). Deducted: the AABB stroke is near-invisible against the body fill (`11-aabbs.png`), and the Sleep-state layer produces no discernible change I could see even with the whole stack asleep (`11b-sleep.png`). |
| 7 | Visual clarity | **4** / 5 | Clean dark canvas, adaptive grid with a correct scale bar at every zoom from 2 to 2000 px/m, clear selection highlight and grab cursor, joints drawn with anchor dots. Deducted for scene auto-fit framing the *ground slab* instead of the action — `01-projectile` opens at 4.7 px/m where the ball is a 2-pixel dot (`02-running.png`). |
| 8 | Performance feel | **5** / 5 | `08-stress-300`: 303 bodies, 618 contacts, **60.0 fps sustained**, `stepTimeMs` 0.4–4.3 ms. Pan, wheel-zoom and pulling a body out of the pile all stayed at 60 fps (`10-pulled.png`). |
| 9 | Scene save/load fidelity | **5** / 5 | Built a scene with the UI (ground, ramp, 3 boxes, a rubber circle), saved it, reloaded the page cold, opened it with the file picker: deep-equal on every body, shape, position, angle, velocity and material value. The only difference in the whole document was a runtime `state` block absent from the saved file. It also ran identically. |
| 10 | Is `STATUS.md` accurate | **5** / 5 | Every number I spot-checked reproduced, several to three figures. See §5. |
| | **Total** | **46 / 50** | |

---

## 2. Bug log

### S2 — visibly wrong but survivable

**B1. The inspector's "Sleep" row is inverted and never reports "asleep".**
*Step 11 / 5.* A static body reads `awake`; a dynamic body reads `static`, whether it is awake or
asleep. Verified at the DOM level, not just by eye:

```
box5 (dynamic, asleep=true)  → <span class="row-label">Sleep</span><span class="mono note">static</span>
box5 (dynamic, asleep=false) → <span class="row-label">Sleep</span><span class="mono note">static</span>
ground (static:true)         → <span class="row-label">Sleep</span><span class="mono note">awake</span>
```

Visible in `05d-ground-selected.png` (ground, `Static ✓`, reads **awake**) and in `04-yank.png`
and `21-asleep.png` (dynamic crates reading **static**). Expected: `awake` / `asleep` for dynamic
bodies and `—` or `static` for static ones. As shipped the row is worse than absent: it is
confidently wrong, and `02-stack`'s headline behaviour is "the stack goes to sleep", which the
inspector will tell you it did not.

**B2. Mass edits to 0 or a negative number are silently ignored and leave the field lying.**
*Step 13.* Selected `box5` (mass 0.25), typed `0`, pressed Enter. The field shows `0`; the body's
mass is still `0.25`. Deselect and reselect and the Mass field now renders **blank** instead of
`0.25`. `-5` behaves the same (field keeps `-5`, body keeps `0.25`). A non-numeric entry blanks
the field. Expected: either reject with visible feedback and snap back to the real value, or
clamp to a legal minimum — not accept, ignore, and then misreport. `13d-mass0.png`.

**B3. A perfectly elastic collision injects energy.**
*Step 13.* Ball dropped from rest at `y = 5` with `restitution = 1`, apex after each bounce:

```
5.000 → 5.155 → 5.330 → 5.499 → 5.662 → 5.845      (+~3 % per bounce, monotonically climbing)
```

With `e = 0.9` it decays correctly but the first apex is 4.223 against an analytic 4.050 (+4 %) —
the same bias leaking in. Expected: `e = 1` is marginally stable or slowly decaying; it must not
climb. (`STATUS.md` discloses this as a known property of the integrator — see §5 — so the fault
is in the engine, not in the reporting.)

**B4. Newton's cradle decays into a synchronous group swing within ~3 s.**
*Step 7.* The scene is authored correctly (steel, `restitution 1`, `friction 0`, radius 0.25,
spacing exactly 0.5). Stepping the first impact one sub-step at a time: incident ball `vx = 2.123`
→ ball4 peaks at `1.703` (80.2 %), and all three middle balls move (peaks 0.236 / 0.305 / 0.305).
Total KE across the impact window drops from 0.4439 to 0.2488 — **44 % of the kinetic energy
destroyed in one collision at `e = 1`.** By `t = 9 s` all five balls share one velocity and one
phase and swing as a rigid block (`07-cradle-15s.png`). Expected: ball0 stops, ball4 leaves at the
incident speed, the middle three stay put.

**B5. Scene auto-fit frames the ground slab, not the subject.**
*Step 2 / 10.* `01-projectile` has a 200 m-wide ground and a 0.25 m ball; it loads at **4.7 px/m**,
so the entire demonstration is a 2–3 pixel dot drifting across an empty screen
(`02-running.png`, `02-mid.png`). `08-stress-300` loads at 5.9 px/m, where 303 bodies are a smear
15 px tall (`10-pulled.png`). Expected: fit to the dynamic bodies, or cap the contribution of
very large static geometry. Workaroundable with the wheel, but it is the first impression two of
the eight showcase scenes make.

### S3 — cosmetic / edge case

**B6. `restitution` above 1 is accepted, displayed, and not honoured.** The field's own tooltip
says "restitution, 0..1". Entering `2` leaves `2` in the box; the body behaves as `e ≈ 1`
(apex sequence identical to B3's `e = 1` run). Either clamp the display or reject the value.

**B7. Angle ° read-out is unbounded.** After a few seconds of shaking a crate, the inspector shows
`Angle ° −6082.68` (`05-shaking.png`). Wrap to ±180 (or ±360).

**B8. The HUD's `contacts` counter reads 0 for a scene that is visibly full of contacts.** A
settled 10-box stack shows `contacts 0`; a settled 300-body pile shows `contacts 0`. It is
counting *active constraints*, which is a defensible thing to count but not what the label says.
`03-stack-10s.png`, `10-settled.png`.

**B9. `fps` and `frame ms` in the HUD can contradict each other.** `02-stack` after 10 s showed
`fps 57.0` beside `frame ms 33.30` (33.3 ms is 30 fps) — one is an EMA, the other is the last
frame, and nothing says so. `03-stack-10s.png`.

**B10. The AABB debug layer is effectively invisible.** The stroke has almost no contrast against
the body fill at default zoom; I had to diff two screenshots to confirm it had drawn at all.
`11-aabbs.png`.

**B11. Mass and Density are shown as editable for static bodies.** Selecting the ground gives
`Mass (kg) 200`, `Density 1 kg/m² · area 200 m²` in live edit fields, for a body whose mass is
infinite. `05d-ground-selected.png`.

**B12. Save discards the named-material link.** A circle created as `rubber` saves as
`density 1.2, restitution 0.85, friction 0.9` with no `material` key and no `materials` block. The
round-trip is numerically exact, but reopening the file and changing the `rubber` definition will
no longer affect the body.

**B13. The scene menu does not reflect a file opened with Open….** After loading `mine.json`
through the picker the dropdown still reads `Scene…`, so there is no indication anywhere of which
scene is loaded. (It *does* update correctly for the eight bundled scenes.)

**B14. The pendulum's rod visually misses its mount.** `04-pendulum` puts the mount box at
`y = 5.15` and the joint's world anchor at `y = 5.00`, so the drawn rod starts 0.15 m below the
block it is supposed to hang from. `07-pend-load.png`.

**B15. Bodies that leave the world are never culled.** A body dragged off the end of the ground
fell past `y = −40` and kept accelerating with nothing to stop it and no way to find it again
short of Reset. Defensible for a sandbox; worth a bound or a "lost body" indicator.

**B16. `window.__sim.loadScene('scenes/02-stack.json')` is rejected.** It raises
`a scene must be a JSON object, got "scenes/02-stack.json"` (shown as a toast, no console error).
The hook takes a parsed object only, while `?scene=` takes a stem *or* a path. Worth accepting a
string for symmetry — the automation contract is otherwise excellent.

### Things I tried to break and could not

Listed because a bug log without them is misleading:

- Zero-size and 1-pixel bodies: silently rejected by all three create tools, no body added, no error.
- Zoom clamps cleanly at 2.0 and 2000.0 px/m with a correct scale bar at both ends.
- 100 Reset clicks, some interleaved with the running loop: 11 bodies, all finite, correct ids, still running.
- Undo/redo is correct across create, delete and inspector edits, and the buttons are properly
  `disabled` with `title="Nothing to undo"` at the ends of the stack.
- No tunnelling I could produce by hand — the grab spring cannot push a body through static geometry.
- `?scene=does-not-exist` produces a helpful error naming all eight valid stems (`20-bad-scene.png`);
  `?scene=../package.json` is handled without an error.

---

## 3. Console

**Zero errors, zero warnings from the application, zero uncaught exceptions, across every session
in this evaluation** — including all eight scenes, all six overlays, every tool, the rule editor,
save/load, 300-body stress, violent dragging, reset spam and two malformed `?scene=` values.

The complete set of console output I observed was:

| Message | Type | Trigger |
|---|---|---|
| `[vite] connecting...` / `[vite] connected.` | `debug` | Vite HMR client on every page load. Dev-server only; not application output. |
| `The specified value "abc" cannot be parsed, or is out of range.` | `warning` | **Mine, not the app's** — I forced a non-numeric string into `<input type="number">` via `el.value=`, which the browser itself warns about. Unreachable through the UI. |

No `pageerror` and no `requestfailed` events fired at any point.

---

## 4. The two things I would fix first

**1. The inspector's Sleep row and the Mass field (B1, B2).** The inspector is this app's
instrument panel — it is where a user goes to find out what the simulation actually thinks. Right
now it states the opposite of the truth about sleep for every body in every scene, and it will
display a mass the body does not have (and then a blank). These are the only two places in the
whole app where it actively misleads rather than merely omits, and both are small, local fixes.
Everything else about the inspector is excellent, which is exactly why these stand out: a user
will trust it.

**2. Scene auto-fit (B5).** Two of the eight benchmark scenes open as a nearly empty screen with a
couple of pixels of content, because the fit is dominated by a 200 m static ground nobody wants to
look at. It is the first thing a new user sees in `01-projectile` — the scene named first in the
menu — and it makes a correct, precise projectile simulation look like nothing is happening.
Fitting to the dynamic bodies (or clamping a static body's contribution to the fit) is a
one-function change with a disproportionate payoff.

I deliberately did **not** put B3/B4 (the solver energy behaviour and the cradle) first. They are
genuine physics defects and they are the harder, more valuable work — but they are already
identified and honestly bounded in `STATUS.md`, whereas B1/B2/B5 are undocumented, cheap, and
degrade the experience of a user who is doing nothing unusual.

---

## 5. Was anything claimed that is not true?

**No. This is the most accurate status document I have audited.** I picked claims that looked
hardest to live up to and checked each one against the running app; every one reproduced, several
to three significant figures.

| Claim | What I measured |
|---|---|
| `STATUS.md` §6: "the far ball leaves with **79.9 %** of the incident speed with the middle three peaking at **0.304 m/s**" | Stepping the first impact one sub-step at a time: incident 2.123 m/s, ball4 peak 1.7029 → **80.2 %**; middle three peaks **0.305 / 0.305 / 0.236 m/s**. Reproduced. |
| `STATUS.md` §4 SHOULD: "top-box drift bounded to 5 cm (**measured 21.8 mm**)", "tilt 0.00459 rad" | 10 s run of `02-stack`: top box `dx = −0.0218 m` — **21.8 mm, exactly** — and asleep. Tilt 0.3913° = 0.00683 rad, slightly worse than the quoted figure but well inside the stated 5 cm bound. |
| `STATUS.md` "Read this first" #4: "With contacts + AABB + velocity all on at 300 bodies, measured frame interval p95 is **33.3 ms (30 fps)**" | 50 samples with those three layers on at 303 bodies: frameMs p50 **33.3**, p95 **33.4**, fps p50 **29.8**. Reproduced to one decimal. |
| §5 MUST: "dragging 3.5 m below the ground left the body at **`y = 0.2494`**" | Dragged `box0` 2.1 m below the ground: `y = 0.249`. Reproduced. |
| §5 MUST: "60 fps with 200 interacting dynamic bodies … the harder 300-body pour also holds: fps p50 59.9" | 303 bodies, 618 contacts: **60.0 fps** sustained, step time 0.4–4.3 ms. Reproduced. |
| §7.2: "No §7.2 control is ever `disabled` **or** `aria-disabled`" | Run/Pause/Step/Reset all report `disabled=false, aria-disabled=null` in both paused and running states, despite being styled dim. Reproduced. 22 `data-testid`s present against the 20 required. |
| README: "`?scene=<stem>` in the URL — e.g. `?scene=02-stack`" | `?scene=02-stack` loads 11 bodies. Also works with a full path. Reproduced. |

The document also **pre-discloses, correctly, things I found independently and would otherwise
have filed as undisclosed defects**:

> "**'Energy is conserved.'** It is not, and no one should claim it. Under semi-implicit Euler an
> `e = 1` bounce gains `v·g·h + (g·h)²/2` of specific energy per bounce by construction."

That is exactly the +3 %-per-bounce climb I measured in B3.

> "`05-newtons-cradle` … Not an ideal cradle — 79.9 %, not 100 % — and the tests assert the
> measured figures rather than the ideal"

True, and the measured figure is right. The one thing I would push back on: this row is marked
**`done, with a stated limit`**, and the stated limit is a per-collision percentage. What a user
actually sees is that the cradle *stops being a cradle* within three seconds and turns into five
balls swinging in unison (`07-cradle-15s.png`). 80 % transfer per impact implies that outcome, but
the document never says the outcome out loud, and "done" is doing some work there. That is
under-disclosure of a consequence, not a false claim — but it is the one row where I think the
verdict flatters the behaviour.

The two "partial" rows I could check (the file-picker load path, and the rule editor being
implemented-but-untested) both turned out to **work** when I drove them: the picker round-tripped
my scene exactly, and a rule I built entirely through the UI fired and scored 308. Both are
labelled `partial` for want of a *test*, not for want of a feature, and the document says so
explicitly. That is the right call, and it is the opposite of overclaiming.

Both `README.md` and `STATUS.md` exist.
