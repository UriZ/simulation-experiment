# Validating the grader

A conformance suite that has only ever been run against a broken implementation is half-tested.
Running it against a deliberately non-functional core proves it has no **false positives**. It
proves nothing about **false negatives** — a wrong tolerance or a wrong analytic target would mark
a *correct* implementation wrong, and would do it to both arms, which corrupts the experiment
rather than merely adding noise to it.

So the suite is run against both ends.

| | MUST | SHOULD |
|---|---|---|
| `planck` adapter — Box2D, written by people who have never seen these tests | **25 / 26** | **5 / 5** |
| gravity-only stub — no collision detection at all | **0 / 26** | **0 / 5** |

The single Box2D failure is `no-banned-deps`, flagging its dependency on planck. That is the check
working: the adapter depends on a banned physics library *on purpose*, and is not an arm.

## Why planck rather than a reference engine of my own

Writing the reference implementation myself would have made the grader partly a mirror of my own
design choices — the exact bias the suite is supposed to be free of. planck is a direct port of
Box2D, so the properties most at risk of a mis-set tolerance (stacking, friction angles, rolling,
restitution, joint stiffness, mass ratios) are all decided by an engine with no knowledge of these
tests. The layer I did have to write — fields, rules, sensors-as-specified, serialisation — covers
the checks that were never in doubt.

The adapter lives in `harness/validation/`. It is not an arm and must never be treated as one.

## What it found

The standing rule while doing this: **when a check fails, the engine is wrong by default.** A check
only changes when the physics says the check was unreasonable, and every change is recorded here.
Six problems surfaced; all six were mine.

| # | Problem | Why it was wrong | Fix |
|---|---|---|---|
| 1 | `restitution-apex` dropped a ball with restitution 1 onto a floor with restitution 0 | The spec never says how two materials combine. `max` bounces, `avg` and `min` do not. The check was testing an unstated convention, not the solver. | Both bodies now carry restitution 1 |
| 2 | `serialize-roundtrip` demanded bit-identical state 200 steps after the round-trip | Warm starting keeps a contact cache across steps, and the spec asks for warm starting (SHOULD) without requiring the cache be serialised. The check punished the recommended technique. | Immediate identity stays strict; continuation is a 1 cm tolerance over 60 steps — a dropped 5 m/s velocity still separates the worlds by metres |
| 3 | `stiffness` and `damping` had no units in the spec | Two correct engines could disagree by orders of magnitude on what `stiffness: 0.5` means | Spec pins them: Hz, and a ratio where 1 is critical |
| 4 | `mass-ratio-1000` required an intact 1000:1 stack | Box2D holds 100:1 and loses the stack by 300:1. The MUST bar was set above the reference implementation. | Split: 100:1 must stay stacked, 1000:1 must merely survive without crushing the light body through the floor — which is what the check always claimed to be about |
| 5 | `snapshot()` compared raw angles | A body that had spun 2π further in one world read as "diverged" from a physically identical one. Any engine storing its transform as sin/cos — Box2D does — fails a round-trip for a purely representational reason. | Angles normalised to (-π, π] before comparison |
| 6 | `revolute-motor` asserted a motor sign the spec never specified | Box2D drives bodyB relative to bodyA; the opposite convention is equally defensible, so half of correct implementations would fail | Spec pins it: `motorSpeed` and limits describe `a` relative to `b`, positive counter-clockwise. Anchors are world coordinates at creation time. |

Three of the six (1, 3, 6) were **spec ambiguities**, not test bugs — places where two correct
implementations could diverge because the spec declined to choose. Those would have shown up as
mysterious one-arm failures with no way to tell whether the arm or the grader was at fault.

Running the suite also surfaced that `results/` was untracked and therefore absent after a clone,
which both graders need in order to write anything.

## Headroom

How close Box2D runs to each bar. A check whose margin is thin is a check to re-examine if an arm
fails it narrowly.

| Check | Box2D | Bar | Margin |
|---|---|---|---|
| `resting-single-body` | 0.0050 m off the surface | 0.01 m | **2×** — the tightest in the suite |
| `projectile` | 0.149 m | 0.3 m | 2× |
| `friction-holds-15deg` | slid 0.0036 m | 0.05 m | 14× |
| `pendulum-period` | 1.9880 s | 1.9869 s ± 5% | 90× |
| `restitution-apex` | 100.1% of drop height | > 70% | comfortable |
| `resting-stack-10` | pen 0.0000, jitter 0.0000 | 0.02 / 0.05 | asleep, so exact |
| `serialize-roundtrip` | 0.000015 m | 0.01 m | 660× |
| `perf-500` | 0.130 ms/step | 16.6 ms | 128× |

`resting-single-body` sitting 0.005 m above the surface is Box2D's linear slop, and it clears the
bar by a factor of two. If an arm fails that check at around 0.01–0.02 m, read it as a tuning
difference rather than a broken solver before counting it against them.

## Looking at the benchmark scenes

The eight scenes were authored programmatically, so they were inspected by running them. The
inspector renders them with the Box2D adapter:

```bash
cd harness/validation
../node_modules/.bin/esbuild viewer.ts --bundle --outfile=viewer.js --loader:.json=json --format=iife
open viewer.html
```

It is a scene inspector for the lab, not a reference implementation of the spec's UI, and no arm
ever sees it. All eight scenes behave: the stack stands, 10° and 25° hold while 40° slides, the
cradle ejects the far ball, the dominoes topple into the sensor and score 10 at about 7 s, the
orbits hold, and the 300-body scene runs 1083 contacts at 3 ms a step.

## Reproducing

```bash
cd harness
npm install
node --import tsx conformance.mjs validation     # expect 25/26 MUST, 5/5 SHOULD
```

Results are committed in `results/conformance-validation.json` and
`results/conformance-stub-arm.json`.

## What is still not validated

- **The scripted eval** (`eval.mjs`) has no equivalent reference. It needs a real app to drive, and
  no third-party sandbox implements this spec's automation contract. Its checks are mostly
  structural — does the hook exist, did bodies move, did the score change — so the false-negative
  risk is lower, but it is not zero and it is not measured.
- **The SHOULD tier passes 5/5 on Box2D**, which means none of those checks is currently
  discriminating against a strong engine. `anti-tunnelling` in particular passes because Box2D
  does time-of-impact solving against static bodies by default. Expect arms to fail it; that
  remains a real signal, just a harsher one than intended.
