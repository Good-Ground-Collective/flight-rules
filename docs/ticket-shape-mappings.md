# Ticket Shape Mappings

A ticket's shape belongs to the Jira project, not to the repository. One engineer often works across several projects that keep the same section of a ticket in different fields. Ticket shape mappings record, per machine and per Jira project, which field holds each section.

flight-rules loads and validates the mappings and `flight-rules check` reports problems with them. `ticket get` reads the mapped fields (see [Reading a mapped ticket](#reading-a-mapped-ticket)), and `ticket edit` and `ticket create` write them back (see [Writing a mapped ticket](#writing-a-mapped-ticket)).

## The folder

Mappings live in the flight-rules home folder: `~/.flight-rules`, or the folder named by `FLIGHT_RULES_HOME` when that is set. The folder holds mappings only. The tracker, statuses and repository stay in the existing config layers.

```text
~/.flight-rules/
  config.json
  config.d/
    10-example-project.json
    20-other-project.json
```

Both `config.json` and `config.d/` are optional. With no folder, or an empty one, nothing changes.

## Merge order

1. `config.json`
2. every `*.json` file in `config.d/`, sorted by file name (plain character order, so `10-a.json` precedes `20-a.json` and `B.json` precedes `a.json`)

Files without the `.json` extension are ignored. When two mappings match the same site, project and issue type, the later one wins. A mapping that lists the ticket's issue type takes precedence over one without `issueTypes`, whatever their order.

## File format

```json
{
  "jira": [
    {
      "site": "example.atlassian.net",
      "project": "ABC",
      "issueTypes": ["Bug"],
      "format": "bug-report",
      "sections": {
        "symptom": "customfield_10101",
        "steps-to-reproduce": "customfield_10102",
        "expected-vs-actual": { "Expected": "customfield_10103", "Actual": "customfield_10104" },
        "environment": { "Product": "customfield_10105", "Environment": "customfield_10106", "Date observed": "customfield_10107" }
      }
    }
  ]
}
```

| Key | Required | Meaning |
| --- | --- | --- |
| `site` | yes | The Jira site. A host name, or a URL such as `https://example.atlassian.net/`, which is reduced to its host name. A port is ignored. |
| `project` | yes | The Jira project key. Compared without regard to case. |
| `issueTypes` | no | Issue types, by name or id, the mapping applies to. Without it the mapping applies to every issue type in the project. |
| `format` | no | `layered-body` or `bug-report`. When set, every section slug must belong to that format. |
| `sections` | yes | Section slug to field. Needs at least one entry. |

A section maps to one field, written as a field id (`customfield_10101`) or a field name, or to an object of label to field for a section built from several fields. The labels keep the order they are written in.

Section slugs are the `--section` slugs of the [layered body](layered-body-format.md) and [bug report](bug-report-format.md) formats.

## Reading a mapped ticket

When a mapping applies to a Jira ticket's project and issue type, `ticket get` fetches the mapped fields with the issue and assembles the body in the flight-rules format: each mapped section under its usual heading, in the format's section order, then every section the mapping does not name, taken from the description. The description keeps the LLM Context block. `--section`, body validation and format detection all read that assembled body. A project with no mapping, and GitHub, read exactly as before.

- **A one-field section** is the field's content: rich text is converted to markdown as the description is, and plain text is used as it is.
- **A section built from several fields** is a list in the mapping's order, such as `**Expected:** ...` then `**Actual:** ...`. An empty field is left out. A field that starts with a list, table, code fence, quote, heading or HTML block goes on its own lines under its `**Label:**`.
- **Headings inside a field** are lowered so none is at level 1 or 2, which would start a new section. Rich-text and plain-text content keeps its headings' relative order, capped at level 6; code fences are left as written.
- **Typed fields** become text: a select or multi-select shows its option values, a date its ISO date, a URL a link, a user their display name, and a number or string as it is. Any other type shows its raw value as text, and `ticket get` lists the field under `warnings`.
- **A section whose mapped fields are all empty** (including an empty list) is read from the description when the description has text under that heading, and reads as an empty section otherwise. This is decided for each section, so a project can start using fields while its older tickets keep their text in the description.
- **When the fields and the description both hold a section**, the fields are shown. If the texts differ, `ticket get` names the section under `warnings`; remove the old copy from the description in Jira to clear it.
- **A field that does not match exactly one Jira field** (unknown, or a name shared by several fields) is listed under `warnings`. When none of a section's fields match, that section is read from the description; otherwise the field is left out of the section.
- **`format`** sets the body format. `ticket get` returns it as `bodyFormat`, and `reproduce-bug`, `verify-ticket`, `execute-work` and `remediate-review` use it before the issue type and `metadata.kind` to tell a bug from a story. A mapping for a `Bug Report` issue type with `format: bug-report` is enough; the ticket needs no metadata. Without a `format`, `bodyFormat` is left out and the format is decided as before.

## Writing a mapped ticket

`ticket edit` and `ticket create` on a mapped Jira ticket split the body by section and send each part where the mapping says. A project with no mapping, and GitHub, write exactly as before. Epics and the other entity kinds are not mapped.

- **A one-field text section** is written to its field, decided by the field's schema: a multi-line text field takes rich text (ADF), a single-line one a plain string. A section emptied in the body clears its field.
- **Everything else goes to the description**: unmapped sections, text before the first heading, and the LLM Context block, which stays in the description and keeps its metadata. A section whose mapped fields Jira no longer lists is read from the description, so it is written there too. The same goes for a section read from the description because its fields are empty: it is written back to the description, whatever its fields' types.
- **A description copy hidden behind a section's fields is kept.** An edit leaves it where it was, unless the edit empties that section, which removes both so the old text does not come back.
- **A section is written only when its text differs from what the field reads as now.** Reads lower the headings inside a field, so rewriting an unchanged section would change the field; an unchanged section is skipped and its field is not touched.
- **Sections built from several fields or from typed fields are read-only**, as are one-field sections on a field that is not text (a select, date, link, user or number). An edit that leaves them as read succeeds and skips them. An edit that changes one fails before anything is written, and the error names the section and its fields. Change those fields in Jira. When all of the section's fields are empty there is nothing to change, so new text for it goes to the description.
- **A section mapped to Jira's `description` field is read-only too.** The description also holds the rest of the body, so an edit that changes such a section, or a create that fills it, fails before anything is written, naming the section and the field.
- **A collapsible block inside a field stays in that field.** A Jira expand or `<details>` block in a mapped field, and an unterminated code fence, do not move text to the description: a section left as read is never rewritten, and after an edited section that holds such a block the block stays with it.
- **One request per edit.** The changed fields and the description go in a single update, so a failure cannot leave a ticket half-written.
- **`ticket create`** writes the one-field sections it can, using the issue type it would create (Story, or Bug for a bug). A project with no `Bug` type creates a bug as the one available issue type that a mapping lists in `issueTypes` with `format: bug-report`, and that mapping supplies the fields and body format; when several available types qualify, the create fails before any write and names them. Text for a section built from several fields or from a typed field goes to the description; a section mapped to the `description` field itself is refused. Before creating, flight-rules reads the project's create metadata for that issue type, every page of it, and when a field is required, has no default, and is neither Jira's own nor already in the request, it fails and creates nothing. When a one-field text section writes that field, the error names the field and the section, and the body must fill it; when the field is typed, such as a select that has its own section, the error says flight-rules cannot write it and to create the ticket in Jira, whether or not a section maps to it; when no section writes a required text field, including one that only a several-field section maps, the error names the field and suggests mapping a text section to it.
- **Validation follows the mapping's `format`.** Both commands validate the body against the `format` the mapping sets, so a `Bug Report` ticket with no metadata is checked as a bug report. Without a `format`, the format is decided as before.

## Checking

`flight-rules check` adds one non-required `ticket-shape` check for each problem it finds, naming the file and the reason: a file that is not valid JSON or has the wrong shape, an unknown section slug, or a slug that does not belong to the mapping's `format`. A file with a problem contributes no mappings; the other files still load, and the rest of `check` runs as usual.

When the configured tracker is Jira and mappings exist, `check` also adds `ticket-shape-fields` checks that resolve every mapped field against the configured site. All are non-required, so they never fail the report. For each mapping on the configured site it reads `GET /rest/api/3/field` and the project's `createmeta` for the mapping's issue types (every type when it lists none), then reports, naming the file, project, section and field:

- **missing**: no Jira field has that id or name, or Jira has it but the project does not offer it, or a listed issue type does not exist in the project. When a mapping lists several issue types, a field every listed type must offer is missing if any of them lacks it, and the report names those types; a mapping with no issue types passes when any issue type of the project offers the field. A project Jira refuses to read (a 404 or 403 on its issue types) is reported for that mapping, and the other mappings are still checked. The whole check is bounded to ten seconds; a timeout skips it with the reason.
- **ambiguous**: a name matches more than one field offered by the project; the matching ids are listed. Use a field id.
- **unsupported**: the field's type is not one the read path renders (rich text, plain text, select, multi-select, date, URL, user and number are).

Mappings for another site are listed as not checked. With no Jira credentials, no configured site, or an unreachable site, one warning says the check was skipped and why; the other checks are unaffected. With no mappings the output is unchanged.
