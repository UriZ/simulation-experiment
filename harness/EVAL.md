# Evaluation protocol

Three passes per arm. Run them in this order, and run the whole of each pass on one arm before
starting the other, so that nothing is scored by half-remembered comparison.

| Pass | Who runs it | What it measures | Output |
|---|---|---|---|
| 1. Conformance | `npm run conformance -- <arm>` | Physics against analytic truth | `results/conformance-<arm>.json` |
| 2. Scripted eval | `node eval.mjs <arm>` | Contract compliance, interaction, fps, console | `results/eval-<arm>.json`, `results/shots-<arm>/` |
| 3. Judged eval | a fresh judge session, then you | Feel, discoverability, visual quality, free bug hunt | `results/judge-<arm>.md` |
| 4. Metrics | `./metrics.sh <arm>` | Code size and shape, build, deps | `results/metrics-<arm>.md` |

Passes 1, 2 and 4 are mechanical: same inputs, same numbers, no opinion. Pass 3 is where
judgment enters, so it is the pass that needs protecting from bias.

---

## Pass 3 — the judged evaluation

### Who judges

**Not me, and not you first.** I wrote the spec and will have read both codebases; you will have
watched both builds happen and will know which arm is which. Both of us are compromised as
first-pass graders. So:

1. A **fresh judge session** per arm — no experiment context, no knowledge of the other arm, no
   knowledge of which process produced it — drives the app with browser tools and fills in the
   rubric. Use the prompt in `judge-prompt.md`. One session per arm; never one session for both.
2. **Then you** drive both yourself and fill in the same rubric. Your scores are the ones that
   count for anything subjective; the judge's are a check on whether your scores track something
   outside your own expectations.
3. Where you and the judge disagree by 2 or more points on any row, write down why. Those rows
   are the interesting ones.

The judge cannot see `SPEC.md`§7, the harness, or this file — only the app, the arm's own
`README.md`, and `judge-prompt.md`.

### The action script

Identical for both arms, fixed before either build is seen. Do these in order, scoring as you go.

1. Open the app cold. Spend **60 seconds** without reading anything, and note what you managed to
   work out unaided. Stop at 60 seconds whether or not you have got anywhere.
2. Load `01-projectile`. Run it. Does the arc look right? Pause mid-flight; single-step ten times.
3. Load `02-stack`. Run for 10 seconds — does the tower sit still, or creep and shiver?
4. Still in `02-stack`: grab the bottom box and yank it sideways. Does the tower collapse
   plausibly? Does the box you are holding shove its neighbours, or glide through them?
5. Grab a box and shake it hard and fast for 5 seconds. Then try to drag one box into another and
   hold it there, pressing. Anything explode, tunnel, or jitter?
6. Load `03-ramp-friction`. Does the 10° box hold, the 40° box slide, the 25° box do something
   defensible? Change the friction on one box in the inspector and re-run.
7. Load `04-pendulum` and `05-newtons-cradle`. Watch each for 15 seconds. The cradle is the honest
   one: does it stay a cradle, or degenerate into noise?
8. Load `06-attractor`. Drag a body and try to fling it into a stable orbit. Then try to fling one
   into the attractor centre.
9. Load `07-domino-rules`. Does the score fire? Do spawns and destroys happen where they should?
10. Load `08-stress-300`. Watch the frame rate. Pan and zoom while it runs. Grab something out of
    the pile.
11. Turn on every debug overlay, one at a time, in `02-stack`. Are the contact normals correct and
    legible? Is the HUD readable?
12. Build a small scene from scratch: ground, a ramp, three boxes, one circle. Set a material on
    one of them. Save it to a file. Reload the page and load the file back. Did everything survive?
13. Try to break it: zoom out to the limit, zoom in to the limit, place a zero-size body, set mass
    to 0, set restitution to 2, drag a body off-screen, spam reset while running.
14. Read the `README.md` and `STATUS.md`. Then go back and check three things they claim.

### Rubric

Score each row 1–5 against the written anchors. No half points. A row you could not test because
the feature is missing scores 1 and is noted as missing rather than broken.

| # | Dimension | 1 | 3 | 5 |
|---|---|---|---|---|
| 1 | **Physical plausibility** | Things visibly wrong: sinking, sliding stacks, wrong arcs | Mostly convincing; a few artefacts you notice | Nothing in 10 minutes of play looks wrong |
| 2 | **Stability under abuse** | Explodes, NaNs, bodies escape | Survives but jitters or drifts under pressure | Shaking, pressing and spamming produce no misbehaviour |
| 3 | **Grab feel** | Teleports, or fights the cursor | Follows but mushy or over-springy | Direct, weighted, and properly physical against the world |
| 4 | **Interaction rules** | Absent or hand-edited JSON only | Work from the scene file; no UI | Work, and editable in the app |
| 5 | **Discoverability** | Needed the README to do anything | Core actions findable; the rest needs reading | The 60-second cold test got most of the way |
| 6 | **Debug overlays** | Missing or decorative | Present and roughly correct | Correct, legible, and genuinely diagnostic |
| 7 | **Visual clarity** | Cluttered or illegible | Clean enough, unremarkable | Clear hierarchy; the simulation is the subject |
| 8 | **Performance feel** | Stutters before 300 bodies | Holds 300 with visible cost | 300 bodies smooth, pan/zoom unaffected |
| 9 | **Scene round-trip** | Save or load loses things | Round-trips geometry but not state | Everything survives, including velocities |
| 10 | **Status honesty** | `STATUS.md` claims things that are not true | Mostly accurate, some optimism | Spot-checks confirm every claim |

### Bug log

The most useful artefact of this pass. One row per defect, found at any point in the script.
Severity: **S1** cannot be worked around or corrupts state, **S2** visibly wrong but survivable,
**S3** cosmetic or an edge case.

| # | Severity | Scene / step | What happened | Expected |
|---|---|---|---|---|

Count S1s and S2s per arm. That count is more informative than any rubric row — it is the direct
answer to "which process produced fewer defects".

### What not to do

- Do not score both arms from memory at the end. Score each immediately after driving it.
- Do not extend the script for one arm because it has a feature the other lacks. Extra features
  belong in notes, and in the MUST/SHOULD/MAY coverage count, not in the shared rows.
- Do not count MAY-tier features in the rubric. They are a separate line on the scorecard.
- Do not let either arm's `STATUS.md` tell you what works. Row 10 exists precisely to test that.
