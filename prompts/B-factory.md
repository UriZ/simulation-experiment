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

## Step 2 — design and instantiate the factory

Build it as real, working infrastructure in this repo, not a description of one:

- Each specialist is a project subagent, defined as a markdown file under `.claude/agents/`
  with its own system prompt, its own narrow scope, and only the tools that role needs.
- A written charter — `FACTORY.md` — covering: the roster and why each role exists; the
  pipeline, as the actual sequence of stages; the delegation rules, i.e. who may invoke whom
  and who may never; the artifact handed over at each boundary and where it lives on disk;
  the entry and exit criteria for every stage; what happens when a gate fails, including the
  retry limit and what escalates to me.
- At least one **independent review gate**: an agent that evaluates work it did not produce,
  against the spec and against a written quality bar, and that can reject and return it.
  No agent approves its own output.
- Handoffs happen through files, not conversation, so that every stage's input is inspectable
  and a stage can be re-run.
- A log — append-only — of every delegation: which agent, what task, what came back, what the
  gate decided. I will read this to understand how the work actually flowed.

Decide the roster and the pipeline yourself. The only structural requirements are the five
bullets above.

## Step 3 — build the simulator through the factory

Work the backlog through your pipeline. Your job in this session is **orchestration, not
implementation**: plan, decompose, delegate, enforce the gates, integrate. Write code yourself
only where a stage explicitly calls for it and no specialist fits — and record that as an
exception in the log.

If a stage keeps failing, or a role turns out to be wrong, fix the factory: amend the agent
definition or the pipeline and say so in the log. Treat the factory as part of the deliverable
and expect to revise it.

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
