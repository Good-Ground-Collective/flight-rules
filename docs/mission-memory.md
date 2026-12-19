# Mission memory

How a skill saves what the next session will need. `orchestrate` writes a handoff before it stops, and `execute-work` keeps the best lessons its workers report. Any skill that learns something a later session on the same epic would want can follow this document.

A session may have a tool named `remember`. It saves a note under a mission or an epic. A note draws no answer, so saving one is allowed while human questions are disabled.

## The four kinds

Each kind has its own fields, and `remember` takes them as written here.

- **Decision.** `question`, `choice` and `reason`. A choice that later work should not reopen. Leave out how it was reached.
- **Problem.** `whatBroke`, `tried` and `fixed` (true or false), plus an `area`: `harness`, `prompt`, `tooling` or `code`. Something that broke, what was tried, and whether it was fixed.
- **Observation.** `note` and `usefulWhen`. A fact about the work that is not obvious from the code, with the situation where it helps.
- **Handoff.** `whereThingsStand` and `next`. Where the work stands when a run stops, and the first thing the next run should do.

## Limits

A note is at most 500 characters, counted across all its text fields together, not each alone. Every note also takes `kind`, an optional `ticket` string and an optional `scope`. A ticket holds at most 3 observations. `remember` refuses a note over a limit and names the reason, such as `observation-limit`. A refusal is not an error: go on, and report it.

## Finding the tool

Look for a tool named `remember`, listed or loadable. When there is none, skip saving and report `not remembered: no remember tool`.

## Scope

Inside a mission, pass no scope: the tool takes the mission's. Outside one, pass `scope: { kind: epic, id: <parent epic> }`. A ticket with no parent epic has nowhere to save, so report `not remembered: no mission and no parent epic`.

## What not to save

- Follow-up work. It becomes a ticket.
- Outcomes, such as what merged. The tracker and the pull requests hold them. The one exception is the brief `whereThingsStand` line of a handoff, which names what merged, what is in review and what parked.

## When a note is not saved

Carry on with the run. For each note not saved, the report has one line: `not remembered: <reason>`.
