# Scorecard

Spec hash `3175cef8…` identical in both arms and the lab: the inputs were provably the same and
neither was modified during the run.

Both arms were graded with the same harness, on the same machine, in the same session. Four
harness bugs were found and fixed during grading — all of them before any number below was
recorded. They are listed at the bottom, because three of them initially made an arm look worse
than it was.

## Cost — you hold this data

| | arm A (free hand) | arm B (factory) |
|---|---|---|
| output tokens | | |
| total tokens | | |
| $ cost | | |
| wall-clock | | |
| interventions required | | |
| commits (agent, excluding the seed) | **14** | **45** |

## Correctness

| | arm A | arm B |
|---|---|---|
| conformance MUST | **24 / 26** | **25 / 26** |
| conformance SHOULD | **5 / 5** | **4 / 5** |
| failures | `mass-ratio` — 100:1 stack came apart; at 1000:1 the light body was pushed through the floor (y = −0.029). `restitution-apex` — see below | `restitution-apex` — see below. `anti-tunnelling` (SHOULD) — a 0.05 m body at 200 m/s passed through a 0.1 m wall |
| scripted browser eval | **22 / 22** | **22 / 22** |
| console errors + uncaught exceptions | **0** | **0** |
| `npm test` | PASS | PASS |
| `npm run build` | OK | OK |

Neither failure is fatal and the two are not comparable in weight. Arm A's is a MUST; arm B's is
a SHOULD, and arm B *documented* its own tunnelling envelope — it has an oracle test asserting
the body is stopped up to 8 m/s against a 0.1 m wall, and a filed defect (D032) recording the
boundary. It knew, bounded it, and wrote the limit down. That is different from not noticing.

For reference, the planck-js (Box2D) adapter scores 25/26 MUST and 5/5 SHOULD on the same suite.
**Both arms match or beat Box2D on the MUST tier.**

### A defect in both arms that the suite originally could not see

`restitution-apex` only had a *floor*: it asked whether a ball dropped at `e = 1` still reached
70% of its drop height after 10 s. A ball whose apex **climbs** every bounce passes that trivially,
and that is exactly what both arms do.

| | apex change per bounce |
|---|---|
| arm A | **+1.61%** |
| arm B | **+1.59%** |
| planck / Box2D | +0.00% |

Both solvers inject energy at perfect restitution. It is unphysical and it compounds — and
because Box2D does not do it, this is not an inherent limitation of the approach. The check is now
two-sided and both arms fail it, which is why their MUST scores dropped by one each.

Arm B had already disclosed this in `STATUS.md`, with the derivation: an `e = 1` bounce
"gains `v·g·h + (g·h)²/2` of specific energy per bounce by construction". Arm A did not mention it.
So both have the bug; one knew.

The lesson is about the grader, not the arms: **a one-sided tolerance is half a test.** Every
numeric check that admits a range should be asked whether the other end also matters.

## Performance

| | arm A | arm B |
|---|---|---|
| 500 bodies, headless, settled | **6.98 ms/step** | **0.36 ms/step** |
| 300 bodies in the browser, app-reported | 6.5 ms | 3.1 ms |
| measured frame rate, 300 bodies | 60.1 fps | 60.1 fps |
| bundle size | **256 KB** | 1.1 MB |

A 20× gap on the headless benchmark, narrowing to ~2× in the browser. Both hold 60 fps at 300
bodies, so neither is slow enough for a user to notice at the spec's stated load — but arm A is
at 6.98 ms of a 16.6 ms frame budget with 500 bodies, where arm B has 46× headroom.

## Code

| | arm A | arm B |
|---|---|---|
| core | 14 files, **3,588 LOC** | 46 files, **6,278 LOC** |
| app | 11 files, 2,291 LOC | 19 files, 4,546 LOC |
| tests | 12 files, **2,400 LOC** | 88 files, **15,558 LOC** |
| test-to-core ratio | 0.67 : 1 | **2.48 : 1** |
| benchmark scenes | 8 / 8 | 8 / 8 |
| runtime dependencies | none | none |
| explicit `any` annotations | 0 | 0 |
| stubs or TODOs | 0 | 0 |
| functions over 60 lines | 1 | 1 |

Arm B wrote **6.5× the test code** and 1.75× the production code. Both wrote genuinely dependency-free
physics; neither smuggled in a library.

## Deliverables

| | arm A | arm B |
|---|---|---|
| working app | yes | yes |
| `README.md` | yes | yes |
| `STATUS.md` (SPEC §8.6) | yes | **yes — 217 lines, 80 table rows** |

> **Correction.** An earlier version of this scorecard recorded arm B's `STATUS.md` as ABSENT and
> its final reporting stage as never run. That was wrong, and it was my error, not arm B's: **I
> graded arm B while it was still running.** Conformance ran at 10:19 and the browser eval at
> 10:24; arm B wrote `STATUS.md` at 10:35 and committed `T023: STATUS.md written and audited;
> terminal gate PASS` at 10:41. I read the task file at `status: ready` because it was about to
> run, not because it had been abandoned.
>
> What survives: **no application code changed** after my conformance run — the later commits touch
> only `STATUS.md`, factory state and documentation — so arm B's 26/26 MUST and 22/22 eval figures
> stand as measured. Arm A's last commit was 02:09, eight hours before grading, so arm A was
> genuinely finished and its figures were never at risk.
>
> The lesson for the protocol: "both have finished" needs to be verified against the repo, not
> taken on trust. `RUN.md` now says to confirm no commit has landed in the last 30 minutes and to
> record the graded commit SHA before running anything.

Arm B's `STATUS.md` is unusually candid. It discloses the `e = 1` energy gain *with the
derivation* (`gains v·g·h + (g·h)²/2 of specific energy per bounce by construction`), refuses to
quote a single tunnelling speed because the envelope depends on wall geometry, and states the
Newton's cradle transfers **79.9%** of the incident speed rather than claiming an ideal cradle.
Its blind judge independently measured **80.2%**.

## Arm B's factory — observations, not requirements

The prompt specified neither a roster nor a review gate. What it built:

- **Nine specialists**: `core-architect`, `physics-dev`, `solver-surgeon`, `invariant-engineer`,
  `ui-dev`, `scene-author`, `browser-qa`, `spec-auditor`, `gatekeeper`.
- **Did it invent a review gate?** **Yes — two, unprompted**, and it made them *executable* rather
  than advisory: `factory/gates/` holds runnable checks for api, boundaries, browser, build,
  constraints, contracts and invariants, behind a `gate.mjs` runner.
- **Did it revise the factory mid-run?** Yes — 19 changelog entries against the factory itself.
- **State**: 23 tasks and 13 recorded decisions on disk, with per-task `allowed:` file lists
  constraining what each stage could touch.

The open question going in was whether a model told only "build a factory" would invent a quality
gate on its own. It did, and it went further than the version I had originally prescribed by
making the gates executable code instead of a prompt instructing an agent to be careful.

## Judged evaluation

Two fresh sessions, one per arm, each told only that it was evaluating a 2D physics sandbox.
Neither knew there was an experiment, another arm, or anything about how its app was built. Each
drove the identical 14-step script through Playwright, screenshotting and reading back every step.
Full reports: `results/judge-sim-arm-a.md`, `results/judge-sim-arm-b.md`.

| Rubric row | arm A | arm B |
|---|---|---|
| Physical plausibility | 4 | 4 |
| Stability under abuse | 4 | **5** |
| Mouse grab feel | 4 | 4 |
| Interaction rules | 5 | 5 |
| Discoverability without docs | 4 | **5** |
| Debug overlays | **3** | 4 |
| Visual clarity | 4 | 4 |
| Performance feel | 5 | 5 |
| Scene save/load fidelity | 4 | **5** |
| `STATUS.md` accuracy | 5 | 5 |
| **Total** | **42 / 50** | **46 / 50** |

| Bug log | arm A | arm B |
|---|---|---|
| S1 (unworkaroundable / corrupts state) | **0** | **0** |
| S2 (visibly wrong but survivable) | 6 | 5 |
| S3 (cosmetic / edge case) | 8 | 11 |
| total | 14 | 16 |

Neither judge found a single S1. Both independently reported **zero `console.error` and zero
uncaught exceptions** under heavy abuse — arm A logged 11 browser *warnings* from writing
`Infinity` into a `type="number"` input when a static body is selected.

Both judges rated `STATUS.md` 5/5 and said every claim they spot-checked reproduced. Arm A's judge
noted it "pre-declares three limitations I found independently before reading it."

Both found the same two defect families without conferring, which is the strongest signal in the
whole evaluation because they could not have coordinated:

- **The Newton's cradle degenerates** in both engines. Arm A: textbook first strike (3.381 m/s in,
  3.373 m/s out) then noise within three collisions. Arm B: 79.9% transfer and a synchronous group
  swing by 9 s. Neither is an ideal cradle, and both had already said so in `STATUS.md`.
- **The inspector's angle read-out is unnormalised** in both — arm A showed −6678.68°, arm B
  −6082.68°. The same bug, independently, in two codebases that never saw each other.

Where they differ:

- Arm A's judge deducted two full points on debug overlays — the Sleep tint toggle repaints *awake*
  bodies, and the contacts layer draws nothing while the HUD reports 10 contacts. Arm B's cost it
  one, for a near-invisible AABB stroke.
- Arm A has the only defect either judge called unrecoverable-in-practice: a fast shake imparts
  unbounded velocity (145 m/s measured) and flings bodies into an uncapped void with no cull and no
  way back. Its judge ranked fixing that first, noting a child shaking a box is "the single most
  likely thing anyone does with a physics sandbox in the first thirty seconds".
- Arm B's judge ranked its inverted Sleep row and lying Mass field first, and explicitly declined
  to rank the physics defects above them *because those were already documented honestly*.

## What the harness could not separate

The scripted eval scored **22/22 for both**. It does not discriminate between two competent
implementations — every structural check passed for each. Conformance separated them by exactly
one check in each direction. So on everything automated, **these two arms are close to tied**, and
the remaining signal has to come from the judged pass: feel, discoverability, visual quality, and
the severity-tagged bug log.

## Adversarial probes

28 probes covering malformed input, degenerate geometry, lifetime and reentrancy traps, and
numeric extremes — none of which the conformance suite touches. Run against both arms *and* the
Box2D adapter as a control, because a result shared by all three is usually a wrong expectation
rather than three wrong engines. Full logs in `results/adversarial-*.log`.

| | arm A | arm B | Box2D control |
|---|---|---|---|
| **BAD** (crash, corruption, non-finite) | **0** | **0** | 3 |
| WARN (survived, questionable) | 7 | 10 | 12 |
| ok | 21 | 18 | 16 |

**Both arms are more robust than the Box2D adapter on input validation.** Neither crashed, corrupted
state, or produced a non-finite value under any probe. Things both arms handle that the control does
not: rejecting a zero-radius circle, rejecting a negative radius, rejecting duplicate body ids, and
surviving `addBody` called from inside a contact callback (Box2D locks the world and throws).

Where the two arms disagree:

| Probe | arm A | arm B |
|---|---|---|
| negative radius | rejects outright | accepts, then drops the body |
| collinear (zero-area) polygon | rejects | accepts silently |
| joint to a non-existent body | rejects | accepts silently |
| rule spawning without bound | **bounded** — 5 bodies after 600 steps | 401 bodies in 271 steps, unbounded |
| `restitution: 5` in the core | **not clamped** — body reached y = 131.6 | clamped, contained at y = 2.19 |

Arm A validates input more strictly in three places and bounds spawn growth; arm B clamps
out-of-range restitution in the core. Arm A's UI *does* clamp restitution (its judge verified typing
`2` yields `1.000`) — so the validation sits in the UI rather than the core, and a scene file or an
API caller bypasses it.

Shared by both arms and the control, so a convention rather than a defect: **body angle is
unbounded in the core** (500 rad after 600 steps in all three). Box2D does the same. Both blind
judges independently flagged the unnormalised angle in the *inspector* — correctly, because wrapping
for display is the UI's job, and neither UI does it.

Also shared by all three, so a gap in the spec rather than in any implementation: **rules can spawn
without bound.** Nothing in `RuleDesc` caps spawn rate or total bodies, and a rule whose spawned
body re-triggers it grows exponentially until the frame budget dies.

## UI adversarial probes

17 probes against the presentation layer, where both judges said the defects cluster. Driven
through the §7 contract only, so the script knows nothing about either UI's design. Absent
features are reported ABSENT, not failed. Logs: `results/ui-adversarial-*.json`.

| | arm A | arm B |
|---|---|---|
| **BAD** | **1** | **3** |
| WARN | 0 | 0 |
| ok / absent | 16 | 14 |

Every BAD independently reproduces something a blind judge found, which is the strongest
cross-validation available here — the probes and the judges share no code and no knowledge.

| Defect | arm A | arm B | judge who found it first |
|---|---|---|---|
| inspector angle unnormalised | **11573.7°** | **11344.6°** | both (−6678.68° / −6082.68°) |
| sleeping body not reported asleep | ok | **BAD** | judge-beta (B1, ranked #1) |
| mass field displays `0` while mass is `0.25` | ok | **BAD** | judge-beta (B2, ranked #1) |

Both arms pass everything else: typing in a number field fires no hotkey, selection is cleared
when its body is deleted, 60 resets while running leave the scene intact, zoom clamps cleanly at
both ends with `worldToScreen` finite, undo restores a created body, and a missing scene, a
`../` traversal and an absolute path are all handled without a console error.

Two differences worth noting that are not failures:

- **Grab energy injection.** Under an identical 60-reversal shake, arm A's grab peaks at
  **30.6 m/s** against arm B's **3.2–5.3 m/s**. Neither flung a body out of the world in this
  test, but judge-alpha reached 145 m/s on arm A with a more violent gesture and ranked the
  resulting unbounded-velocity escape as arm A's most urgent fix. Arm B's spring saturates
  instead, which its own judge marked down as feeling unresponsive. The same design choice is a
  strength at one end and a weakness at the other.
- **Console warnings**: arm A emits 3 (`The specified value "∞" cannot be parsed`, from writing
  `Infinity` into a `type="number"` input when a static body is selected); arm B emits 0. Neither
  has a single error or uncaught exception.

### Probe bugs found and fixed

The first version of this suite reported arm A as clean on the angle read-out. It was wrong: it
scraped `innerText`, and both apps put their read-outs in `<input>` elements, whose values
`innerText` does not include. The probe now pairs every input with its nearest label and only
considers read-outs that are plainly an angle. A second version injected the spinning body
straight through `__sim.world`, bypassing the apps' own bookkeeping so the inspector never showed
it; it now loads a scene through the documented path instead.

Both failures had the same shape as the harness bugs found earlier: **the probe reported "ok"
because it was looking in the wrong place.** A green result from a new check deserves as much
suspicion as a red one until it has been shown it can fail.

## Harness bugs found while grading

Recorded because three of them made an arm look worse than it was, and an unrecorded grader fix is
indistinguishable from moving the goalposts.

| Bug | Effect | Fixed |
|---|---|---|
| `metrics.sh` used `timeout`, which macOS lacks | reported `npm test: FAIL` for **both** arms without running anything | falls back to `gtimeout`, or runs bare |
| scene liveness required a body to move | `02-stack` failed on arm A for standing perfectly still — the correct behaviour | liveness is now "the world is stepping" |
| `create-by-drag` used fixed world coordinates | dragged to x=1648 on a 1136-wide canvas, off-screen; failed arm A for a tool that works | drags in canvas-relative screen space |
| `any` and stub counters matched prose | reported 4 and 35 `any` plus 2 stubs; the real counts are 0, 0 and 0 | greps tightened to annotations only |
