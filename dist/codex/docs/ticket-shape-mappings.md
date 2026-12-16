# Ticket Shape Mappings

A ticket's shape belongs to the Jira project, not to the repository. One engineer often works across several projects that keep the same section of a ticket in different fields. Ticket shape mappings record, per machine and per Jira project, which field holds each section.

flight-rules loads and validates the mappings and `flight-rules check` reports problems with them. `ticket get` reads the mapped fields (see [Reading a mapped ticket](#reading-a-mapped-ticket)). Writing them back is built on top of this.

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
- **An empty mapped field** (including an empty list) reads as an empty section, as an empty description section does.
- **A field that does not match exactly one Jira field** (unknown, or a name shared by several fields) is listed under `warnings`. When none of a section's fields match, that section is read from the description; otherwise the field is left out of the section.
- **`format`** sets the body format. `ticket get` returns it as `bodyFormat`, and `reproduce-bug`, `verify-ticket`, `execute-work` and `remediate-review` use it before the issue type and `metadata.kind` to tell a bug from a story. A mapping for a `Bug Report` issue type with `format: bug-report` is enough; the ticket needs no metadata. Without a `format`, `bodyFormat` is left out and the format is decided as before.

## Checking

`flight-rules check` adds one non-required `ticket-shape` check for each problem it finds, naming the file and the reason: a file that is not valid JSON or has the wrong shape, an unknown section slug, or a slug that does not belong to the mapping's `format`. A file with a problem contributes no mappings; the other files still load, and the rest of `check` runs as usual.
