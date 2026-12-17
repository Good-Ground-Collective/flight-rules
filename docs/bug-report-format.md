# Bug Report Format

The body shape every Jira `Bug` ticket follows. It is a sibling of the
[layered body format](./layered-body-format.md): human-readable prose at the top,
agent-facing detail in collapsed `<details>` blocks beneath, and one machine-read
YAML block at the bottom. The reporter states the symptom, `reproduce-bug` fills
in the diagnosis, `execute-work` builds against it, and `verify-ticket` confirms
the fix, all from the same document.

## Three readers, one document

1. **A human triaging the bug** — reads the prose sections from *Symptom* through
   *Evidence*, and looks at the before/after images.
2. **`reproduce-bug` and `execute-work`** — expand *Reproduction Notes* for the API
   calls that carry the symptom, the selectors, and the data setup.
3. **Machines** — read the structured YAML in the *LLM Context* block, which
   round-trips through `BodyMetadataService.parse` / `splice` (see
   `src/tasks/body-metadata/body-metadata.ts`).

The section reader is `src/tasks/body-sections/body-sections.ts`, which reads
the body with the bug report parser of
`@good-ground-collective/agentic-communication-standards`. It matches level-2
heading text ignoring case, so the heading strings below are the contract:
change one and its section stops parsing.

## Skeleton

Emit the sections in this exact order. Headings and the two `<details>` summaries
are verbatim. The outer fence is four backticks because the skeleton carries a
three-backtick `yaml` fence of its own.

````markdown
## Symptom

<One paragraph. What the user sees. The grounding; everything below ties back to this.>

## Environment

<Host, build or version, account or role, browser, date observed.>

## Steps To Reproduce

1. <Human-followable step.>
2. <Another.>

> [!CAUTION]
> **Trap for QA:** <why it can look fine but isn't. Optional.>

## Expected vs Actual

**Expected:** <…>
**Actual:** <…>

## Root Cause

<One line or a short list. Filled in by reproduce-bug.>

## Fixed When

- [ ] <Independently verifiable condition. execute-work and verify-ticket read this.>

## Evidence

![Before](./before.png)
![After](./after.png)

<details><summary>Reproduction Notes</summary>

<Agent-facing. The API calls that carry the symptom, selectors, data setup,
the reversible-mutation recipe. Plain markdown.>

</details>

<details>
<summary>LLM Context</summary>
<!-- flight-rules:metadata -->

```yaml
# EntityMetadata fields spliced by BodyMetadataService
```

</details>
````

## Sections and slugs

Each section has a `ticket get --section <slug>` slug, a writer, and a place in the
lifecycle. The slug is the heading in kebab-case.

| Heading | `--section` slug | Writer | Notes |
| --- | --- | --- | --- |
| Symptom | `symptom` | reporter | The grounding paragraph. |
| Environment | `environment` | reporter | Where and when the bug was seen. |
| Steps To Reproduce | `steps-to-reproduce` | reporter | Human-followable; carries the optional Trap for QA. |
| Expected vs Actual | `expected-vs-actual` | reporter | The gap, stated plainly. |
| Root Cause | `root-cause` | `reproduce-bug` | One line or a short list. |
| Fixed When | `fixed-when` | `reproduce-bug` | Returns `items[]` from its `- [ ]` checklist. |
| Evidence | `evidence` | `reproduce-bug` | Before/after images, attached natively in Jira. |
| Reproduction Notes | `reproduction-notes` | `reproduce-bug` | Matched by its `<summary>` text, case-insensitive, like Guided Walkthrough. |

The reporter writes Symptom, Environment, Steps To Reproduce, and Expected vs
Actual. `reproduce-bug` fills Root Cause, Fixed When, Evidence, and Reproduction
Notes. `verify-ticket` and `execute-work` read Fixed When to know when they are
done, and do not edit it.

## Validation

flight-rules validates a bug ticket body against the published schema,
`@good-ground-collective/agentic-communication-standards/schemas/bodies/bug-report.v1.json`,
through the validators of the same package. It judges the body as the markdown
reads: a missing or empty required section, or a malformed LLM Context block,
is a problem that names its section.

- **On write**, `ticket`, `epic` and `initiative` `create` and `edit` reject a
  body that fails, before any tracker write. `ticket edit` makes one tracker
  read first, to learn the ticket's type. The error names each failing
  section. Technical designs are free-form and are never validated.
- **On read**, `ticket`, `epic` and `initiative` `get` add
  `bodyValidation: { format, ok, problems: [{ section, message }] }` to the
  result and never fail. A node written before the format existed loads with
  `ok: false` and its problems.
- **`--skip-body-validation`** overrides the write check for a body that is
  deliberately off-format, the way `--allow-local-paths` overrides the portable
  context check. Fix the sections named in the error instead when the body is
  meant to follow the format.

A ticket is validated as a bug report when `PrecedenceBodyFormatDetector` picks
this format: the `format` of the ticket's [shape mapping](ticket-shape-mappings.md)
when the project has one, then `metadata.kind`, then an issue type of `Bug`, then
the leading `## Symptom` heading. On `ticket edit`, only a stored `Bug` type counts as a
type signal; any other stored type falls through to the heading, so a ticket
created as a Story can still be edited into a bug report. On `ticket create`
the kind is `--kind`, else `metadata.kind`, else the body's LLM Context kind,
else `bug` when the body opens with `## Symptom`; the chosen kind is stored as
`metadata.kind`.

`ticket create --kind bug` chooses this format explicitly: the body is validated
as a bug report, `metadata.kind: bug` is stored, and the tracker creates a
Bug-typed ticket. A Jira project with no Bug type uses the one available issue
type its [shape mappings](ticket-shape-mappings.md) list with `format:
bug-report`; with several such types the create fails, naming them, and with
none Jira fails with a clear error. GitHub is sent the `Bug` issue type; if the
create is rejected with a 422, it is retried once without the type, so the
ticket is still created and `metadata.kind` is the durable signal. Any other
error, or a failure of the retry, is raised. When the bug kind is only inferred
(the `## Symptom` heading, the body's LLM Context kind, or `metadata.kind`, with
no `--kind`), a project with no Bug type still uses its one mapped bug-report
type, the create fails and names them when there are several, and Jira creates
a Story when there are none; `metadata.kind: bug` is still stored. `--kind
story` creates a layered-body ticket. A `--kind` or `metadata.kind` that
conflicts with another source of kind is rejected. `ticket edit` reads the
ticket's stored `metadata.kind` and issue type with one extra tracker read, so a
Bug ticket is checked against the bug report sections even when the new body
lacks `## Symptom`.

## Rules

- **`## Fixed When` uses the `- [ ]` checklist grammar.** The reader parses each
  item into `items[]`, marking `done` true for `- [x]`, exactly as it does for
  Acceptance Criteria. `verify-ticket` and `execute-work` walk that array.
- **Reproduction Notes is a separate `<details>` block.** It sits below Evidence
  and never goes inside the YAML fence. A nested code fence in the notes would
  close the `yaml` fence early and corrupt the metadata.
- **The Trap for QA renders as a Jira panel.** The `> [!CAUTION]` admonition under
  Steps To Reproduce maps to an Atlassian Document Format (ADF) panel, so the
warning survives the trip from
  markdown to Jira instead of flattening to a quote.
- **The format is identified by the shape mapping's `format`, then
  `metadata.kind`, then issue type, then the heading.** A mapping that sets
  `format` is the project's own statement of its shape, so a `Bug Report` type
  mapped to `bug-report` is a bug report with no metadata; `ticket get` returns
  that format as `bodyFormat`. Without a mapping, an explicit `metadata.kind` in the LLM Context YAML wins. Without
  one, an issue type of `Bug` selects this format and any other real type
  selects the layered body. A leading `## Symptom` heading is the last
  fallback.
- **Only the sentinel-keyed YAML is managed by `BodyMetadataService`.** It keys off
  the `<!-- flight-rules:metadata -->` sentinel and rewrites only the fenced YAML
  beneath it; everything above, all prose and both `<details>` blocks, is left
  byte-identical on `splice`.
