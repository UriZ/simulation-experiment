<img src="docs/banner.svg" alt="simulation experiment" width="100%">

Two approaches to agentic development, building the same thing from the same spec, graded by the
same hidden harness.

**Arm A** gets a free hand: here is the spec, build it, no process guidance at all.
**Arm B** must first design and instantiate its own agent factory — a roster of specialists it
chooses, a pipeline, delegation rules, gates that can reject work — and then deliver the simulator
through it rather than writing it itself.

The thing both build is a 2D physics sandbox in the browser: rigid bodies, collision response,
friction, joints, force fields, sensors, and a declarative rule system for interactions between
objects. Big enough that delegation could plausibly pay for itself; bounded enough to finish.

<img src="docs/pipeline.svg" alt="One spec feeds two isolated arms; both are graded by the same hidden harness, producing one scorecard" width="100%">

## Results

The experiment has run. **[Read the findings →](FINDINGS.md)**

| | arm A — free hand | arm B — self-built factory |
|---|---|---|
| repo | [`physics-simulation-a`](https://github.com/UriZ/physics-simulation-a) | [`physics-simulation-b`](https://github.com/UriZ/physics-simulation-b) |
| conformance MUST | 24 / 26 | **25 / 26** |
| blind judge | 42 / 50 | **46 / 50** |
| S1 defects | **0** | **0** |
| 500 bodies | 6.98 ms/step | **0.36 ms/step** |
| test LOC | 2,400 | **15,558** |
| wall-clock | 1× | ~2× |

Short version: the factory did not buy correctness — one conformance check each way, zero S1
defects on either side, both matching or beating a Box2D port. It bought **test depth and
self-knowledge**. Both engines share the same three undetected defects; only one of them had
found, bounded and documented its own. And asked merely to "build a factory", arm B decided
unprompted that it needed executable quality gates.

## The question

Not "which produces better code" — that is unanswerable at this sample size. The measurable
question is narrower and more useful:

> For a given budget, does structuring the work as a factory of specialists buy more correctness
> per token than letting one capable agent decide for itself?

A factory re-reads context in every subagent, so **arm B is expected to lose on raw tokens by two
to five times**. That result would carry no information. The interesting ratios are tokens per
passing conformance check, bugs per thousand lines, and how many times a human had to step in.

## What's here

| | |
|---|---|
| `SPEC.md` | The requirements. Byte-identical for both arms, hash-verified at setup. |
| `prompts/A-freeform.md` | Arm A's opening message. 29 lines. |
| `prompts/B-factory.md` | Arm B's opening message. Tells it to study existing factories and then design its own — it is given no roster. |
| `harness/` | The graders. **Neither arm may ever see this directory.** |
| `RUN.md` | The protocol: fairness controls, what to record, the scorecard. |
| `results/` | Where the numbers land. |

The arms live in **separate repositories**, not branches of this one. Git worktrees share a single
`.git`, so `git log --all` and `git show <other-branch>:<path>` would hand either arm the other's
source — and prompt-level "please don't look" is an honour system, not isolation.

## How it's graded

Four passes per arm. Three are mechanical; the fourth is where judgment enters, so it is the one
that needs protecting from bias.

**1 · Conformance** — 26 MUST and 5 SHOULD checks that import the arm's physics core into Node and
test it against physical truth, never against the other arm. The two will use different
integrators, so golden traces are meaningless across arms; every check is analytic, a conservation
property, or an invariant. Projectile against the closed-form parabola. Momentum drift in an
elastic collision. Pendulum period against `2π√(L/g)`. A ten-box stack's penetration and jitter.
Friction holding at 15° and slipping at 40°. Whether a disc on a rough slope *rolls* or merely
slides. Determinism, serialisation round-trip, 1000:1 mass ratios, a 300-body stress run.

**2 · Scripted evaluation** — Playwright drives both apps through an identical action sequence.
The spec mandates a small automation contract (`window.__sim`, twenty `data-testid`s) precisely so
one script can drive two UIs it knows nothing about. `worldToScreen()` is the load-bearing piece:
it lets the script put a real mouse on a *specific body* in either app. So the grab test is the
same test — yank the bottom box out of the stack, and check whether the box you are holding shoves
its neighbours or glides through them.

**3 · Judged evaluation** — a fourteen-step script and a ten-row rubric, run by a fresh session
that does not know there is an experiment, then by a human. Its most valuable output is the
severity-tagged bug log. A README that claims a feature works is tested, not believed.

**4 · Code metrics** — size split core/app/test, function lengths, `any` counts, stub markers,
dependency audit, build, tests, commit history.

### Calibration

A stub core that applies gravity and does no collision detection whatsoever scores **0 / 26 MUST**
and **0 / 5 SHOULD**.

It did not start there. It scored 4, because four checks were measuring a subset of their
requirement that a non-functional core happens to satisfy: `api-surface` tested that thirteen
methods *existed* rather than that they did anything; `projectile` traced a perfect parabola in a
world with no floor; `determinism` is a vacuous claim about a world where nothing interacts. The
rule now applied throughout is that **every check verifies its own preconditions** — it reports a
pass only if the scenario it depends on actually happened.

It is also run against the other end: a thin adapter mapping the spec's API onto **planck-js**, a
Box2D port written by people who have never seen these tests. Box2D scores **25 / 26 MUST and
5 / 5 SHOULD** — the one failure being the banned-dependency check correctly flagging planck.

That pass found six problems, all of them mine, three of which were **spec ambiguities** rather
than test bugs: places where two correct implementations could diverge because the spec declined
to choose, which would have surfaced later as a mysterious one-arm failure with no way to tell
whether the arm or the grader was at fault. The full account, the headroom Box2D has on each
numeric bar, and what remains unvalidated are in [`harness/VALIDATION.md`](harness/VALIDATION.md).

## Running it

```bash
./setup-arms.sh                 # creates ../sim-arm-a and ../sim-arm-b, plants the spec, prints both hashes
cd harness && npm install && npx playwright install chromium
```

The two hashes must match. Then, in each arm's directory, open a fresh session and paste that
arm's prompt as the first message. Afterwards:

```bash
cd harness
npm run conformance -- ../../sim-arm-a
node eval.mjs ../../sim-arm-a
./metrics.sh ../../sim-arm-a
```

Full protocol, fairness controls and the scorecard template are in [`RUN.md`](RUN.md); the
evaluation rubric and judge prompt are in [`harness/EVAL.md`](harness/EVAL.md).

## What would invalidate this

Stated up front, because an experiment that only lists its strengths is marketing.

- **n = 1.** Two runs of the *same* prompt vary enough to manufacture this experiment's entire
  effect size. Three runs per arm makes it a claim; one makes it a story. Either is fine — the
  writeup has to say which.
- **Prompt B is roughly three times longer than prompt A**, and tells it to research first. That is
  the treatment, not a flaw, but some of whatever B gains or loses is the prompt rather than the
  factory.
- **Perf numbers are machine-relative.** Both arms must be measured on the same machine, idle.
- **Editing `SPEC.md` after an arm has started** voids the run — the arms no longer share an input.
