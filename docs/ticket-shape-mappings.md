# Ticket Shape Mappings

A ticket's shape belongs to the Jira project, not to the repository. One engineer often works across several projects that keep the same section of a ticket in different fields. Ticket shape mappings record, per machine and per Jira project, which field holds each section.

flight-rules loads and validates the mappings and `flight-rules check` reports problems with them. Reading and writing the mapped fields is built on top of this.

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

## Checking

`flight-rules check` adds one non-required `ticket-shape` check for each problem it finds, naming the file and the reason: a file that is not valid JSON or has the wrong shape, an unknown section slug, or a slug that does not belong to the mapping's `format`. A file with a problem contributes no mappings; the other files still load, and the rest of `check` runs as usual.

When the configured tracker is Jira and mappings exist, `check` also adds `ticket-shape-fields` checks that resolve every mapped field against the configured site. All are non-required, so they never fail the report. For each mapping on the configured site it reads `GET /rest/api/3/field` and the project's `createmeta` for the mapping's issue types (every type when it lists none), then reports, naming the file, project, section and field:

- **missing**: no Jira field has that id or name, or Jira has it but the project does not offer it, or a listed issue type does not exist in the project. When a mapping lists several issue types, a field every listed type must offer is missing if any of them lacks it, and the report names those types; a mapping with no issue types passes when any issue type of the project offers the field. A project Jira refuses to read (a 404 or 403 on its issue types) is reported for that mapping, and the other mappings are still checked. The whole check is bounded to ten seconds; a timeout skips it with the reason.
- **ambiguous**: a name matches more than one field offered by the project; the matching ids are listed. Use a field id.
- **unsupported**: the field's type is not one the read path renders (rich text, plain text, select, multi-select, date, URL, user and number are).

Mappings for another site are listed as not checked. With no Jira credentials, no configured site, or an unreachable site, one warning says the check was skipped and why; the other checks are unaffected. With no mappings the output is unchanged.
