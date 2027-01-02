# Native installation and configuration

The native packages contain the same shared skills and resolved worker prompts. The native harness owns permissions and scheduling. E6's SDK/MCP adapters are not required to use these native packages.

## Select the configuration host

The CLI inside `dist/claude` or `dist/codex` reads its generated `flight-rules-install.json` to select its host. This works after relocation and when invoking `bin/flight-rules.mjs` directly. `FLIGHT_RULES_HOST=claude|codex` overrides that selection; library callers can supply `createFlightRules({ host })` with highest priority. An explicit `hostSettings` adapter still owns its settings layers.

The generic npm CLI keeps the historical Claude default. For Codex, export `FLIGHT_RULES_HOST=codex` in the invoking shell or use the Codex package's CLI. `flight-rules config show` reports `host`, all layer paths and each value's source. An unknown host is an error, never a fallback. `FLIGHT_RULES_HOME`, when used, names the installation root containing docs and native metadata.

| Scope | Claude | Codex (flight-rules-owned JSON) |
| --- | --- | --- |
| user | `$CLAUDE_CONFIG_DIR/settings.json`, otherwise `~/.claude/settings.json` | `~/.agents/flight-rules.settings.json` |
| project | `.claude/settings.json` | `.agents/flight-rules.settings.json` |
| local | `.claude/settings.local.json` | `.agents/flight-rules.settings.local.json` |
| file | Existing config selected by `flight-rules config path` | Same legacy compatibility and explicit override |

Precedence remains user → project → local → file. Claude uses `pluginConfigs["flight-rules@flight-rules"].options`; Codex's neutral files hold the values directly. The CLI does not invent settings in Codex's native `config.toml`. Keep machine-local settings untracked. Credentials stay out of these settings: they are in the environment, or in the [saved Jira login](./jira-sign-in.md).

Linked worktrees fall back to the main checkout for absent local/file layers. Existing legacy files retain their precedence, including a legacy file created under the other host. A new Codex file layer defaults to `.agents/flight-rules.local.md`. Use `config set/unset --scope` for changes. Migration is explicit: preserve the original, compare all values and sources, and remove it only after the user has authorized that migration.

## Claude Code

Use the native marketplace commands to add `Good-Ground-Collective/flight-rules`, then install `flight-rules@flight-rules`. The marketplace points to `dist/claude`. Inspect `claude plugin list` for the installed path. Confirm agent discovery through the running host’s registry. On the inspected version, `plugin details` reports zero agents despite successful runtime discovery; the native installation proof checks the initialization registry directly.

Put that plugin's `bin` directory on PATH or invoke its `bin/flight-rules` by absolute path. Claude discovers the plugin's agents through its manifest. There is no separate copy into project agents. For a local development checkout, `--plugin-dir <absolute-dist/claude>` is a separate development loading path, not proof that a marketplace install succeeded.

## Codex

Add the marketplace with `codex plugin marketplace add Good-Ground-Collective/flight-rules`. On the inspected CLI, install with `codex plugin add flight-rules@flight-rules --json`; use `/plugins` or the desktop plugin directory where that is the available installation surface. See the [official plugin installation guidance](https://learn.chatgpt.com/docs/plugins) and [marketplace authoring guidance](https://developers.openai.com/plugins/build/plugins). Inspect the native install result for the actual cache path and put its `bin` directory on PATH.

The generated `flight-rules-install.json` includes each resolved neutral `registration` and the native file checksum for installation integrity. It is package metadata, not a workflow permission manifest.

The plugin loads skills; the emitted standalone custom-agent files require a registration step. From the installed Codex plugin's CLI, run:

```sh
flight-rules agents status --scope project
flight-rules agents install --scope project
```

Run in the repository root. Project registrations go to `.codex/agents`; `--scope user` instead uses `$CODEX_HOME/agents`, defaulting to `~/.codex/agents`. These are Codex's [documented custom-agent locations](https://learn.chatgpt.com/docs/agent-configuration/subagents). The full npm package can install its bundled Codex registrations too.

Installation copies missing definitions and accepts identical files. It checks every expected definition before writing, refuses differing existing files and symlinks inside the installation paths, and leaves unrelated definitions/settings intact. To upgrade a differing definition, compare it with the new package, back up the old file, and explicitly remove it before reinstalling. There is no overwrite or permission-widening flag. Reload a trusted native session after installation; project trust and managed configuration remain host decisions.

`agents status` returns `evidence: "files-only"`. Confirm actual native discovery in the fresh host, then run `flight-rules check --workflow <name>` for the environment probes described in [workflow-preflight](./workflow-preflight.md). A successful copy does not guarantee dispatch availability; handle actual host failures when invoking the named worker. No runtime evidence file is needed.

For project registrations, trust must apply to the actual workflow checkout. Trusting another scratch repository or the marketplace directory is insufficient. In the E5 live proof, valid role files remained unselectable until the operator trusted that specific test checkout; the spawn tool then exposed its `agent_type` selector. Inspect the live tool schema: a generic `task_name` label is not proof that a named registration can be selected. Do not automatically trust arbitrary repositories to make the check pass.

### Codex sandbox troubleshooting

When session policy or an operation failure identifies a Codex sandbox restriction, read [Codex sandbox diagnostics](./codex-sandbox.md), also available through `flight-rules doc codex-sandbox`. This guidance applies only to Codex; it is not a shared workflow prerequisite.

## Version warnings

The `flight-rules` command on PATH and the installed plugin can be different releases. Claude Code puts a plugin's commands after your own PATH, so a separately installed older copy wins. Both of these compare the two:

- The start of a session. The plugin's `SessionStart` hook, on Claude Code and Codex, shows one line with both versions and how to update. It runs for a new session only, not on resume or compaction. Codex runs it once you trust the plugin's hooks in `/hooks`. It is the plugin's own file that runs, so it warns even when the command on PATH is too old to know about this.
- `flight-rules check`. A mismatch adds a `plugin-version` check with `required: false`, so it never fails the check. The MCP server's `check` tool does not include it. `check` compares with the plugin of the [selected host](#select-the-configuration-host) only: the generic npm CLI defaults to Claude Code, so a Codex user of that CLI must set `FLIGHT_RULES_HOST=codex` for `check` to compare with the Codex plugin.

To update the command, upgrade whatever put it on PATH, or point PATH at the installed plugin's `bin` directory. To update the plugin, run `claude plugin update flight-rules@flight-rules` (add `--scope` for a project or local install), or `codex plugin marketplace upgrade flight-rules && codex plugin add flight-rules@flight-rules`, then start a new session.

The plugin's version comes from Claude Code's `plugins/installed_plugins.json` under `$CLAUDE_CONFIG_DIR` or `~/.claude`, taking the install that applies to the working directory: local over project over user, with a managed install over all of them. For Codex it is the highest version folder under `plugins/cache/<marketplace>/flight-rules/` in `$CODEX_HOME` or `~/.codex`.

Nothing is reported when the versions match, there is no installed plugin or its record can't be read, there is no command on PATH, the command fails or takes more than two seconds, or either side is a development build (including a Codex `local` install).

## Evidence boundaries

Implementation targets inspected here: Codex CLI 0.162.1 and Claude Code 2.1.296. Recheck native commands when versions differ. Deterministic tests cover host selection, source integrity, repeat installation, conflicts, settings precedence and worktree fallback. Native discovery and the full model-driven RFC → breakdown → implementation proof are recorded separately; the latter belongs to E5's workflow proof ticket #250.

See the [installed workflow proof](./installed-workflow-proof.md) for reproduction commands, real verifier failure/retry evidence and the actual human decision round trip. Its model execution remains separate from the discovery-only checks below.

Run `npm run test:installation:native` with both native clients installed. The script installs local marketplace copies into temporary host configuration directories, checks Claude's initialization registry, checks Codex's installed skill registry, and tests each Codex role with a malformed negative control before restoring it. It sends no model turns. Temporary evidence remains at the reported scratch path for inspection; remove that directory when finished.

The [2026-10-13 discovery result](./evidence/native-installation-2026-10-13.json) observed all 13 skills and seven named registrations on both clients. The assembled development artifact retained version 1.76.0; CLI and registration-manifest SHA-256 values identify the exact tested bytes. This is installation/discovery proof, not the full workflow execution proof.
