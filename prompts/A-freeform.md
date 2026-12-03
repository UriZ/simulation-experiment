# Prompt A — free hand

Paste this as the first message of a fresh session whose working directory is the arm-A repo.

---

Your working directory contains `SPEC.md`: the requirements for a 2D physics sandbox web app.
Read it and build it.

How you do that is entirely your call — architecture, tooling, the order you work in, how you
test, whether you plan first or start coding, whether you work alone or delegate to subagents.
I have no process preference. Use whatever you judge gives the best result.

Ground rules:

- Everything you create goes in this directory, and this directory is the whole of your world:
  do not read, search or list anything outside it on this machine. It is already a git
  repository — commit as you go, in whatever granularity you prefer.
- Online documentation and references are fine. Other people's code on this computer is not.
- The constraints in `SPEC.md` §1 are not negotiable — in particular, no third-party physics,
  collision or linear-algebra library, and the `src/core/` boundary and §2 API signatures
  exactly as written. Everything the spec does not fix is yours to decide.
- Don't ask me to make decisions you can make yourself. If something in the spec is genuinely
  ambiguous, choose the sensible reading, note it in `STATUS.md`, and keep going.

Stop when you judge the work done, or when you hit the budget I've set for this session —
whichever comes first. Finish by writing `STATUS.md` as described in §7: an honest, itemised
report of what is done, what is partial and what is not done. I will be grading against it,
and an inaccurate status report is worse than an incomplete simulator.
