# Native plugin packages

`NativePluginCompiler` assembles native packages under `dist/claude` and `dist/codex`. Both contain canonical skills and resources, docs, the bundled CLI and executable shim, model bindings and native manifests. Claude also contains native Markdown agent registrations and existing Claude hooks. Codex contains standalone TOML agent registrations under `.codex/agents`, the reasoning profile and `hooks/hooks.json` with the sub-agent status and mission marker hooks.

The Claude manifest also registers the [MCP server](mcp.md#the-claude-code-plugin) under the name `flight-rules`. It runs the package's own CLI with `node`, on the folder Claude Code gives as the project. People's permission rules contain the server name, so it does not change. The Codex manifest registers no server.

Canonical identity lives in `adapters/plugin.json`; version comes from the root package. Skill and document bytes are copied unchanged. Agent metadata is emitted from the neutral registry, with the canonical prompt body preserved. A fresh assembly replaces the owned target tree so removed resources do not survive an earlier build. Source symlinks and a symlinked output parent fail validation before replacement.

```typescript
import { NativePluginCompiler } from '@good-ground-collective/flight-rules';

const plugin = new NativePluginCompiler({ sourceDir: '/path/to/flight-rules' }).compile();
const codex = new NativePluginCompiler({ sourceDir: '/path/to/flight-rules' }).compile('codex');
console.log(plugin.directory, plugin.agents);
```

Build the CLI before assembly. The normal `npm run build` does both. The native CLI resolves docs inside its own package after relocation; hook commands use that package's bin directory. Native validation and a live fixture can be run with:

```bash
claude plugin validate dist/claude/.claude-plugin/plugin.json
node scripts/test-agents-live.mjs dist/claude
```

The live command uses three Claude sessions capped at $1 each. The complete tree passed validation and the three-role failing-to-passing fixture on Claude Code 2.1.296. In-process tests also check every canonical resource byte, decoded prompts, relocation, executable permissions, stale-file removal and source/output symlink rejection.

The Codex tree's manifest is `.codex-plugin/plugin.json`. It ships no root Agent Plugins `plugin.json`: Codex prefers that format when present and loads no plugin hooks from it, which would drop the plugin hooks. Codex discovers skills from the plugin, but its plugin manifest has no agent component. Installing the plugin therefore does not register `.codex/agents` in a consuming project. E5 will handle project registration and CLI placement; this package supplies their native source files. The Codex tree emits none of the Claude commit hooks, only the [version warning](native-installation.md#version-warnings), [sub-agent status](subagent-status.md), mission marker and [mission stop](mission-stop-hook.md) hooks from `adapters/codex/hooks.json`. `diagnostics.json` records that omission, absent per-agent tool allowlists, parent sandbox overrides and ignored Claude color metadata.

The generated repository catalog at `.agents/plugins/marketplace.json` points to `./dist/codex`, relative to the repository root. Its canonical template is `adapters/codex/marketplace.json`. Run the installed client's parser and read-only marketplace APIs against a relocated fixture with:

```bash
node scripts/test-codex-agent-config.mjs dist/codex
```

The check copies the package's actual `.codex` files into a trusted temporary project, requires an intentionally malformed role to generate a parser warning, then requires all seven generated roles to load without warnings. It also discovers the native catalog, reads the plugin and checks every canonical skill name and version. It makes no model turns or installation changes. Codex 0.162.1 passed these checks. This proves native parsing and discovery; actual Codex execution, model access and orchestrated permissions remain later work. The packaged CLI resolves docs after relocation, but consumers still need to expose it on PATH.

The build copies marketplace templates from `adapters/<host>/marketplace.json` after assembling both complete trees. Release preparation commits both trees with their catalogs, moving the Claude marketplace source to `dist/claude` and removing the legacy root plugin manifest in the same commit. Source PRs omit generated artifacts; see [release artifact ownership](release-artifacts.md) for reproducible checks and reinstall instructions.
