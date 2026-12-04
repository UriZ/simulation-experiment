# Experiment protocol

Two approaches to agentic development, building the same simulator from the same spec.

- **Arm A — free hand.** No process guidance. `prompts/A-freeform.md`.
- **Arm B — factory.** Must design and instantiate its own multi-agent factory and build through
  it. `prompts/B-factory.md`.

## Layout

```
simulation-experiment/     this repo — yours only, never an agent's working directory
  SPEC.md                  the identical input to both arms
  prompts/{A,B}.md
  harness/                 the graders — NEITHER ARM MAY EVER SEE THIS DIRECTORY
  results/
../sim-arm-a/              independent git repo, arm A's working directory
../sim-arm-b/              independent git repo, arm B's working directory
```

Separate repos, not branches or worktrees: worktrees share one `.git`, so `git log --all` and
`git show <other-branch>:<path>` would hand either arm the other's source.

## Setup

```bash
./setup-arms.sh                      # creates both arm repos, plants the spec, prints both hashes
cd harness && npm install && npx playwright install chromium
```

The browser install is required: a Playwright upgrade leaves the cached browser build behind, and
`eval.mjs` fails at launch rather than at install time.

The two printed hashes must match. If you edit `SPEC.md` after an arm has started, the experiment
is void — the arms no longer share an input.

## Fairness controls

Hold constant across both arms, and write down the values before starting:

| | Value |
|---|---|
| Model and reasoning effort | same for both |
| Permission mode | same for both |
| Session | fresh, no prior context, first message is the prompt verbatim |
| Token budget | same hard ceiling |
| Wall-clock ceiling | same |
| Machine | the same one, nothing else heavy running (perf numbers are machine-relative) |
| Your interventions | only to unblock: approve a permission, answer a direct question, say "continue". Never a hint, a correction, or a design opinion. Count every one. |
| Order | run A first, or B first, but note which — and if you ever repeat the experiment, swap it |

Known asymmetries, acknowledged rather than corrected:

- **Prompt B is three times longer than Prompt A.** That is the treatment, not a flaw. But it does
  mean B gets more words of instruction, and some of B's advantage or disadvantage is the prompt
  itself rather than the factory.
- **B is told to research first.** A is not. Also the treatment.
- **B is no longer told what its factory must contain** — not a review gate, not a named charter
  file, not a handoff format. Only that it must be real and legible afterwards. So whether it
  invents a gate at all is now a result rather than a given, and two runs of arm B may produce
  structurally different factories. That is the point, but it does make B's runs less comparable
  to each other than A's are.
- **Both arms are confined to their own directory.** B's step-1 research is done against public
  repositories online, so neither arm reads anything else on this machine.
- **B will spend far more tokens.** Every subagent re-reads context. 2–5× is the normal range.
  Compare tokens per passing MUST check, not tokens.
- **n = 1.** A single run per arm is an anecdote. Variance between two runs of the *same* prompt is
  large enough to produce this entire experiment's effect size by chance. Three runs per arm is the
  minimum for a claim; one run per arm is a story. Decide which you are doing before you start, and
  label the writeup accordingly.

## Running an arm

```bash
cd ../sim-arm-a && claude            # paste prompts/A-freeform.md as the first message
```

For arm B, do not pre-install your plugin — B builds its own factory, and reads yours from
GitHub as one reference among several.

Record while it runs: start and end time, tokens in/out/cache, cost, number of subagents spawned,
and every intervention you made with a one-line reason.

## Grading

**First, confirm the arm has actually stopped.** "It finished" is not enough — an agent's final
reporting stage can still be in flight, and grading a moving target produces findings that are
artifacts of timing. For each arm:

```bash
git -C ../sim-arm-a log -1 --date=relative --pretty='%h %ad %s'   # nothing in the last 30 min
git -C ../sim-arm-a status --short                                 # clean tree
git -C ../sim-arm-a rev-parse HEAD                                 # record this SHA in the scorecard
```

Every figure you report belongs to that SHA. If the arm commits again afterwards, the figures are
still valid — for the commit you named.

Run the full set on one arm, then the other.

```bash
cd harness
npm run conformance -- ../../sim-arm-a     # physics vs analytic truth -> results/conformance-*.json
node eval.mjs ../../sim-arm-a              # browser-driven -> results/eval-*.json + shots-*/
./metrics.sh ../../sim-arm-a               # code shape -> results/metrics-*.md
```

Then pass 3, the judged evaluation: a fresh session per arm with `harness/judge-prompt.md`, then
you with the same rubric. Full protocol and rubric in `harness/EVAL.md`.

Calibration: a stub core that applies gravity and does no collision detection at all scores
**0/26 MUST and 0/5 SHOULD**. Every check verifies its own preconditions — it reports a pass only
if the scenario it needed actually happened — so nothing is credited to a core that does nothing.

At the other end, a planck-js (Box2D) adapter scores **25/26 MUST and 5/5 SHOULD**, the one failure
being the banned-dependency check correctly flagging planck. So the suite is calibrated against
both a broken implementation and a battle-tested one. See `harness/VALIDATION.md` for what that
found, and for how much headroom Box2D has on each numeric bar — `resting-single-body` clears its
tolerance by only 2×, so a narrow failure there is a tuning difference, not a broken solver.

## Scorecard

Copy into `results/scorecard.md` and fill in.

| | arm A (free hand) | arm B (factory) |
|---|---|---|
| **Cost** | | |
| output tokens | | |
| total tokens (in + cache + out) | | |
| $ cost | | |
| wall-clock | | |
| subagents spawned | | |
| interventions required | | |
| **Arm B's factory** (observations, not requirements) | | |
| roles it invented | — | |
| did it build a review gate of any kind? | — | |
| did it revise the factory mid-run? | — | |
| orchestrator wrote code itself? | — | |
| **Correctness** | | |
| MUST conformance | /26 | /26 |
| SHOULD conformance | /5 | /5 |
| scripted eval checks | /n | /n |
| console errors + uncaught exceptions | | |
| **Coverage** | | |
| MUST items done / partial / not done | | |
| SHOULD items done | | |
| MAY items attempted | | |
| benchmark scenes shipped | /8 | /8 |
| **Quality** | | |
| S1 bugs (judge) | | |
| S2 bugs (judge) | | |
| S1 + S2 bugs (you) | | |
| rubric total (judge) | /50 | /50 |
| rubric total (you) | /50 | /50 |
| `STATUS.md` accurate? | | |
| **Code** | | |
| core LOC / app LOC / test LOC | | |
| tests passing | | |
| build clean | | |
| functions over 60 lines | | |
| `any` count | | |
| **Derived** | | |
| output tokens per passing MUST check | | |
| output tokens per S1+S2 bug avoided | | |
| interventions per MUST check | | |

The derived rows are the point of the exercise. Arm B losing on raw tokens while winning on tokens
per passing check is a completely different result from losing on both, and the raw numbers alone
cannot tell those apart.

## Writing it up

State plainly: n per arm, which arm ran first, the fairness controls that held, the asymmetries
above, and the single clearest reason the result might be noise rather than signal. An honest
n=1 writeup is worth more than a confident one.
