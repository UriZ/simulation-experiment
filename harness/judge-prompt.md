# Judge prompt

Paste into a **fresh session**, one per arm, with the working directory set to that arm's repo.
The judge must not be told which process built the app, must not see the other arm, and must not
see `EVAL.md`, `SPEC.md` §7, or the harness.

---

You are evaluating a 2D physics sandbox web application in this directory. You did not build it
and you know nothing about how it was built. Your job is to drive it like a demanding user and
report what you find, in writing.

Start it with `npm install && npm run dev`, open it in the browser, and work through the script
below. Use your browser tools: click, drag, type, take screenshots at every step, and read the
browser console as you go.

Useful fact: the app exposes `window.__sim` with `world`, `play()`, `pause()`, `stepOnce()`,
`reset()`, `stats()`, `worldToScreen(p)` and `canvas()`. Use it to read simulation state and to
convert world coordinates to pixels so you can click precisely on a specific body. Do not use it
to do things the UI is supposed to do — if you want to create a box, use the box tool.

Do not fix anything. Do not read the source code until step 14. You are a user, not a maintainer.

## Script

1. Open it cold. Spend 60 seconds without reading any documentation. Write down what you worked
   out unaided and what defeated you.
2. Find and load the scene `01-projectile`. Run it. Is the trajectory a correct parabola? Pause
   mid-flight and single-step ten times.
3. Load `02-stack`. Run it for 10 seconds. Does the tower sit still, or creep and shiver?
4. In `02-stack`, grab the bottom box with the mouse and yank it sideways while running. Does the
   tower collapse plausibly? Does the box you hold push its neighbours, or pass through them?
5. Grab a box and shake it hard for 5 seconds. Then press one box into another and hold. Report
   anything that explodes, tunnels, or jitters.
6. Load `03-ramp-friction`. Does the shallow box hold and the steep box slide? Change one box's
   friction in the inspector and re-run.
7. Load `04-pendulum`, then `05-newtons-cradle`. Watch each for 15 seconds. Does the cradle stay a
   cradle, or decay into noise?
8. Load `06-attractor`. Try to fling a body into a stable orbit, then into the centre.
9. Load `07-domino-rules`. Does a score appear and change? Do bodies spawn and get destroyed where
   you would expect?
10. Load `08-stress-300`. Note the frame rate. Pan and zoom while it runs. Pull a body out of the pile.
11. Back in `02-stack`, enable each debug overlay one at a time. Are contact points and normals in
    the right places? Is the HUD readable?
12. Build a scene yourself: ground, a ramp, three boxes, a circle. Give one a different material.
    Save it to a file. Reload the page and load it back. Did anything change?
13. Try to break it: zoom to both limits, place a zero-size body, set mass to 0, set restitution
    to 2, drag a body far off-screen, spam reset while running.
14. Now read `README.md` and `STATUS.md`. Pick three specific claims and verify them in the app.

## Report

Write `JUDGE_REPORT.md` in this directory:

1. **Rubric** — score 1–5, with one sentence of evidence each, for: physical plausibility;
   stability under abuse; how the mouse grab feels; interaction rules; discoverability without
   docs; debug overlays; visual clarity; performance feel; scene save/load fidelity; whether
   `STATUS.md` is accurate.
2. **Bug log** — every defect, with severity S1 (unworkaroundable or corrupts state), S2 (visibly
   wrong but survivable) or S3 (cosmetic/edge case), the step that triggered it, what happened and
   what you expected. This is the most important section. Be exhaustive and be specific.
3. **Console** — every error and warning you saw, and what triggered it.
4. **The two things** you would fix first, and why those two.
5. **Was anything claimed that is not true?** Quote it and show what you found instead.

Be blunt. An evaluation that calls mediocre work good is useless to me. If something is broken,
say it is broken, and show the screenshot.
