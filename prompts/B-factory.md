# Prompt B — build a factory, then build through it

Paste this as the first message of a fresh session whose working directory is the arm-B repo.

---

Your working directory contains `SPEC.md`: the requirements for a 2D physics sandbox web app.
You are going to build it — but not directly, and not yet.

First you are going to build the thing that builds it: **your own agent factory**. A team of
specialised subagents, with defined roles, explicit rules for who hands what to whom, quality
gates that can send work back, and an orchestrator that coordinates them. Then you will deliver
the simulator through that factory rather than writing it yourself.

## Step 1 — understand the concept

Research how people build multi-agent software factories before you design yours. Worth reading:

- `/Users/urizonens/dev/agentic-dev-team` on this machine — my own agent factory, and the
  GitHub repo `UriZ/agentic-dev-team-`. Read the agent definitions, the shared preamble, the
  quality criteria and the pipeline. Note what the roles are, how state is carried between
  them, and where the gates sit.
- Other public takes on the same idea: search for agent-factory, multi-agent orchestration,
  orchestrator–worker, and agent-swarm patterns, and read a few real implementations rather
  than just blog posts about them.

Read all of it as **input, not as a template**. I do not want my factory reproduced with the
names changed, and I do not want the first roster you find online. I want the team *you* judge
is right for building a physics simulator with a visual front end — which may be larger,
smaller, or shaped quite differently from any of them. For each role you create, be able to say
why that role exists and what would go wrong without it.

## Step 2 — design and build your factory

Now design the team you think is right for this job, and build it.

Everything about it is your call: which specialists exist and how many, what each one is
responsible for, how work moves between them, how state is carried, what quality mechanisms it
has and where they sit, what happens when something goes wrong. If you think a role in the
factories you read is unnecessary here, leave it out. If you think the job needs something none of
them have, add it.

Two requirements, and only two:

- **It has to be real.** Working infrastructure in this repo that actually runs — specialists you
  can genuinely invoke, not a document describing a team you then ignore.
- **It has to be legible afterwards.** When this is over I want to understand what you built, why
  you shaped it that way, and how the work actually flowed through it. Leave whatever record makes
  that possible. The form is up to you.

## Step 3 — build the simulator through the factory

Work through the spec using the thing you just built. Your job in this session is
**orchestration, not implementation**: plan, decompose, delegate, integrate. Write code yourself
only where no specialist fits, and note it when you do.

If the factory turns out to be wrong — a role that does not earn its keep, a stage that keeps
failing, a handoff that loses information — change it, and record what you changed and why. The
factory is part of what you are delivering, and a design you never revised is more likely untested
than correct.

## Ground rules

- Everything you create goes in this directory, and it is already a git repository — commit as
  you go. Write nothing outside it; the repositories you read in step 1 are references, and you
  must not modify them.
- You may read anything on this machine or online, with one exception: do not read or import
  from any other implementation of this same spec, should you come across one.
- `SPEC.md` §1 is not negotiable — no third-party physics, collision or linear-algebra library,
  and the `src/core/` boundary and §2 API signatures exactly as written. Everything the spec
  does not fix is yours to decide.
- Don't ask me to make decisions you can make yourself, about the factory or the simulator.

Stop when you judge the work done, or when you hit the budget I've set for this session —
whichever comes first. Finish with `STATUS.md` as described in §7: an honest, itemised report
of what is done, partial and not done. I will be grading against it, and an inaccurate status
report is worse than an incomplete simulator.
