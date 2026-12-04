# Findings

One spec, two processes, one hidden grader.

- **Arm A — free hand.** No process guidance at all. → [`physics-simulation-a`](https://github.com/UriZ/physics-simulation-a)
- **Arm B — self-built factory.** Told to design its own team of specialists and deliver through
  it; given no roster, no pipeline, and no requirement to have a review gate. →
  [`physics-simulation-b`](https://github.com/UriZ/physics-simulation-b)

Both were graded blind against the same harness, on the same machine, from a byte-identical spec
(`sha256 3175cef8…`, verified in both arms).

## The numbers

| | arm A | arm B | control (Box2D) |
|---|---|---|---|
| conformance MUST | 24 / 26 | **25 / 26** | 25 / 26 |
| conformance SHOULD | **5 / 5** | 4 / 5 | 5 / 5 |
| scripted browser eval | 22 / 22 | 22 / 22 | — |
| core adversarial probes — BAD | **0** | **0** | 3 |
| UI adversarial probes — BAD | **1** | 3 | — |
| blind judge rubric | 42 / 50 | **46 / 50** | — |
| judge bug log — S1 | **0** | **0** | — |
| judge bug log — S2 / S3 | 6 / 8 | 5 / 11 | — |
| console errors, uncaught exceptions | **0** | **0** | — |
| 500 bodies, headless | 6.98 ms/step | **0.36 ms/step** | 0.13 ms/step |
| core / app / test LOC | 3,588 / 2,291 / 2,400 | 6,278 / 4,546 / **15,558** | — |
| agent commits | 14 | 45 | — |
| wall-clock | 1× | **~2×** | — |
| tokens | 1× | **more** | — |

## What the factory bought

**Not correctness.** One conformance check each way. Zero S1 defects in either. Zero console
errors in either. Both match or beat a Box2D port on the MUST tier. Both are genuinely
dependency-free engines a competent graphics programmer would be content to have written. On the
axis the experiment was nominally about, the two processes are a wash.

**Test depth.** 15,558 lines of test against 6,278 of core — a 2.48:1 ratio, where arm A ran
0.67:1. Arm B's suite includes an `oracle/` directory asserting measured envelopes rather than
ideals.

**Self-knowledge, which is the real difference.** Both engines inject energy at `e = 1`
(+1.61% and +1.59% per bounce; Box2D is +0.00%). Both degrade the Newton's cradle. Arm B had
*found, bounded and documented* its defects — the energy gain with its derivation, the tunnelling
envelope expressed as a function of wall geometry rather than a flattering single speed, the
cradle at a measured 79.9% rather than a claimed 100%. Arm A's `STATUS.md` did not mention the
energy gain.

Both blind judges scored `STATUS.md` 5/5 and found every claim reproduced. But only one of them
wrote, unprompted: *"this is the most accurate status document I have audited."*

That difference showed up in how a reviewer prioritised. Arm B's judge explicitly declined to rank
the physics defects first **because they were already disclosed**, and went after the undocumented
inspector bugs instead. Honest disclosure redirected review effort to where it was actually needed.

**A quality gate it was never asked for.** The prompt deliberately specified no review gate, so
that inventing one would be a result rather than an instruction. Arm B built two — `spec-auditor`
and `gatekeeper` — and went further than the version I had originally prescribed by making them
*executable*: `factory/gates/` holds runnable checks for api, boundaries, browser, build,
constraints, contracts and invariants, behind a `gate.mjs` runner. A prompt telling an agent to be
careful is advice; a script that exits non-zero is a gate. It chose the latter without being told.

## What the free hand bought

Roughly half the wall-clock and fewer tokens, for a product that is a hair behind on correctness
and ahead on three things: a 4× smaller bundle (256 KB vs 1.1 MB), stricter input validation in
the core (it rejects collinear polygons, joints to non-existent bodies, and negative radii, where
arm B accepts or silently drops them), bounded rule spawning, and **one UI defect against arm B's
three**.

Arm A's engine is also the more *direct* one to use: under an identical shake its mouse grab peaks
at 30.6 m/s against arm B's 3.2–5.3. Its judge called the grab responsive and then ranked the
resulting unbounded-velocity escape as the single most urgent fix in the app. Arm B's spring
saturates instead, and its judge marked that down as feeling unresponsive. The same design choice,
penalised at both ends by two judges who never spoke.

## What neither process caught

Three defects survived both pipelines, and arm B's nine specialists and seven executable gates did
not catch any of them:

1. **Energy injection at perfect restitution.** Both engines. Box2D does not do it, so it is not
   inherent to the approach.
2. **The Newton's cradle degenerates.** Both engines, by different routes.
3. **The inspector displays an unnormalised angle** — 11,573° and 11,344°. Both UIs.

Two independently written codebases converging on the same three defects says the failure modes
belong to the problem, not to either process. More process did not help. A test that had checked
for them would have.

## What this says about evaluation

The grader was wrong more often than either arm was.

`restitution-apex` only had a *floor* — does the ball still reach 70% of its drop height. A ball
whose apex **climbs forever** passed it trivially, and both arms climb. The check was blind in the
exact direction where both arms were defective, and found it only once a two-sided version was
written.

That was one of eight grader defects found while grading: `npm test` reported FAIL for both arms
because macOS has no `timeout`; a scene-liveness check failed arm A for a stack standing perfectly
still, which was the correct behaviour; a drag probe aimed at x=1648 on a 1136-wide canvas; two
counters matched English prose; a UI probe read `innerText`, which excludes the `<input>` values
where both apps keep their read-outs; another injected a body through a path that bypassed the
apps' bookkeeping. **Three of these made an arm look worse than it was.** One of them — reporting
arm B as missing a required deliverable — was the single most damaging claim in the first draft of
the scorecard, and it was an artifact of grading an arm that was still running.

Every one of those failed the same way: **the check reported "ok", or reported a failure, because
it was looking in the wrong place.** The rule that came out of it is that a green result from a new
check deserves exactly as much suspicion as a red one, until it has been shown it can go red.

## The honest summary

Arm B produced a modestly better product — one conformance check, four rubric points, 20× headless
performance, 6.5× the tests — for roughly twice the wall-clock and more tokens. Four rubric points
between two different judges is well inside judge variance; the conformance and bug deltas are
firmer ground, and they are small.

The large, unambiguous differences are not in the artifact. They are in **how much the process knew
about what it had built**, and in the fact that a model asked only to "build a factory" independently
decided it needed executable quality gates. If you are choosing between these processes for
correctness alone, the evidence does not justify the cost. If you are choosing for work where
*knowing and stating what is broken* matters — anything handed to someone else to maintain, operate
or trust — that is where the factory earned its keep.

**n = 1 per arm.** This is a story, not a claim. Two runs of the same prompt vary enough to produce
most of the deltas above. Three runs per arm would be the minimum to assert any of it.
