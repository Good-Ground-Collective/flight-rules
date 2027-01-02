import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const expectedTools = [
  "epic-create",
  "epic-edit",
  "epic-get",
  "epic-link-initiative",
  "epic-plan",
  "epic-review-plan",
  "initiative-create",
  "initiative-edit",
  "initiative-get",
  "initiative-plan",
  "initiative-review-plan",
  "mission-status",
  "pr-comment",
  "pr-create",
  "pr-edit",
  "pr-list",
  "pr-merge-status",
  "pr-request-review",
  "pr-rerun-review",
  "pr-thread-reply",
  "pr-threads",
  "pr-update-branch",
  "tdd-comment",
  "tdd-create",
  "tdd-edit",
  "tdd-get",
  "ticket-advance",
  "ticket-block",
  "ticket-comment",
  "ticket-create",
  "ticket-edit",
  "ticket-get",
  "ticket-label",
  "ticket-status",
  "ticket-transitions",
  "ticket-unblock",
  "users-get",
];

const pluginRoot = process.argv[2];
const scratch = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-plugin-mcp-")));
const [project, elsewhere, home, path] = ["project", "elsewhere", "home", "path"].map((name) =>
  join(scratch, name),
);

for (const directory of [project, elsewhere, home, path, join(project, ".claude")])
  mkdirSync(directory);

writeFileSync(
  join(project, ".claude/flight-rules.local.md"),
  ["---", "tracker: github", "repo: fixture/from-project", "---", ""].join("\n"),
);

const ghCall = join(scratch, "gh-call.json");
const ghStub = [
  `#!${process.execPath}`,
  "const call = { cwd: process.cwd(), args: process.argv.slice(2) };",
  `require("node:fs").writeFileSync(${JSON.stringify(ghCall)}, JSON.stringify(call));`,
  'process.stdout.write("[]");',
].join("\n");

writeFileSync(join(path, "gh"), ghStub);
chmodSync(join(path, "gh"), 0o755);
symlinkSync(process.execPath, join(path, "node"));

const { mcpServers } = JSON.parse(
  readFileSync(join(pluginRoot, ".claude-plugin/plugin.json"), "utf8"),
);
assert.deepEqual(Object.keys(mcpServers), ["flight-rules"]);

const fill = (value) =>
  value
    .replaceAll("${CLAUDE_PLUGIN_ROOT}", pluginRoot)
    .replaceAll("${CLAUDE_PROJECT_DIR}", project);
const { command, args } = mcpServers["flight-rules"];
const transport = new StdioClientTransport({
  command: fill(command),
  args: args.map(fill),
  cwd: elsewhere,
  env: { PATH: path, HOME: home },
  stderr: "pipe",
});
const client = new Client({ name: "installed-plugin-proof", version: "1.0.0" });

try {
  await client.connect(transport);

  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(({ name }) => name).sort(), expectedTools);

  const listed = await client.callTool({ name: "pr-list", arguments: { ticket: ["1"] } });
  assert.equal(listed.structuredContent?.status, "success", JSON.stringify(listed));

  const call = JSON.parse(readFileSync(ghCall, "utf8"));
  assert.equal(call.cwd, project);
  assert.ok(call.args.includes("--repo"), `gh ran without --repo: ${JSON.stringify(call.args)}`);
  assert.equal(call.args[call.args.indexOf("--repo") + 1], "fixture/from-project");

  console.log(JSON.stringify({ toolsListed: tools.length, projectFolderServed: true }));
} finally {
  await client.close();
  await transport.close();
  rmSync(scratch, { recursive: true, force: true });
}
