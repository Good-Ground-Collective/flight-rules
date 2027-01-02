import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installFakeGh } from "../../github-login/__tests__/fake-gh.js";
import { MissionMarkerStore } from "../../hooks/mission-marker/mission-marker-store.js";
import {
  renewedBody,
  send,
  startFakeSignInService,
  type FakeSignInService,
} from "../renewal/__tests__/fake-sign-in-service.js";
import { cloudId, saveFileLogin } from "../renewal/__tests__/saved-jira-login.js";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const binary = join(root, "bin", "flight-rules.mjs");
const libraryMcp = join(root, "dist", "mcp.js");

interface Run {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

interface AtlassianRequest {
  path: string;
  authorization: string | undefined;
}

type Answers = Record<string, { status?: number; body: unknown; afterMs?: number }>;

const jira = `/ex/jira/${cloudId}/rest/api/3`;
const confluence = `/ex/confluence/${cloudId}/wiki/api/v2`;

const issue = (key: string, summary: string) => ({
  id: key,
  key,
  fields: { summary, status: { name: "To Do", statusCategory: { key: "new" } }, labels: [], description: null, issuelinks: [] },
});

const emptyList = { body: { results: [] } };

const answers = (): Answers => ({
  [`${jira}/user/assignable/search`]: { body: [{ accountId: "a1", displayName: "Ada" }] },
  [`${jira}/issue/PRJ-1`]: { body: issue("PRJ-1", "An epic") },
  [`${jira}/search/jql`]: { body: { issues: [issue("PRJ-2", "A ticket")] } },
  [`${jira}/issueLinkType`]: { body: { issueLinkTypes: [{ name: "Blocks", inward: "is blocked by", outward: "blocks" }] } },
  [`${confluence}/pages/123`]: {
    body: {
      id: "123",
      title: "A design",
      body: { atlas_doc_format: { value: JSON.stringify({ type: "doc", version: 1, content: [] }) } },
    },
  },
  [`${confluence}/pages/123/properties`]: emptyList,
  [`${confluence}/pages/123/footer-comments`]: emptyList,
  [`${confluence}/pages/123/attachments`]: emptyList,
});

describe("the built programs with only a saved Jira login", () => {
  let cwd: string;
  let home: string;
  let service: FakeSignInService;
  let atlassian: Server;
  let received: AtlassianRequest[];
  let served: Answers;
  let env: Record<string, string>;
  let preload: string;

  beforeEach(async () => {
    cwd = mkdtempSync(join(tmpdir(), "fr-saved-login-"));
    home = join(cwd, ".flight-rules");
    service = await startFakeSignInService();
    received = [];
    served = answers();
    atlassian = createServer((request, response: ServerResponse) => {
      const { pathname } = new URL(request.url ?? "/", "http://127.0.0.1");
      received.push({ path: pathname, authorization: request.headers.authorization });
      const answer = served[pathname] ?? { status: 404, body: { errorMessages: [`nothing at ${pathname}`] } };
      setTimeout(() => send(response, answer.status ?? 200, answer.body), answer.afterMs ?? 0);
    });
    await new Promise<void>((resolve) => atlassian.listen(0, "127.0.0.1", resolve));
    const address = atlassian.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;

    preload = join(cwd, "to-fake-atlassian.mjs");
    writeFileSync(
      preload,
      `const real = globalThis.fetch;
globalThis.fetch = (input, init) => real(String(input).replace("https://api.atlassian.com", "http://127.0.0.1:${port}"), init);
`,
    );
    mkdirSync(join(cwd, ".claude"));
    writeFileSync(
      join(cwd, ".claude", "flight-rules.local.md"),
      "---\ntracker: jira\njiraHost: acme.invalid\njiraProject: PRJ\nconfluenceSpaceKey: DOC\n---\n",
    );
    env = {
      PATH: `${installFakeGh(cwd, "exit 1").path}:/usr/bin:/bin`,
      HOME: cwd,
      XDG_STATE_HOME: home,
    };
  });

  afterEach(async () => {
    await service.close();
    atlassian.closeAllConnections();
    await new Promise<void>((resolve) => atlassian.close(() => resolve()));
    rmSync(cwd, { recursive: true, force: true });
  });

  const signedIn = (minutesLeft = 60) =>
    saveFileLogin(home, { service: service.address, minutesLeft, host: "acme.invalid" });

  const savedAt = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

  function run(args: string[], input = ""): Promise<Run> {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ["--import", preload, binary, ...args], { cwd, env, timeout: 20_000 });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on("error", reject);
      child.on("close", (exitCode) => resolve({ exitCode, stdout, stderr }));
      child.stdin.end(input);
    });
  }

  function startMission(): void {
    new MissionMarkerStore({ env: { XDG_STATE_HOME: home, FLIGHT_RULES_HOME: home } }).write({
      v: 1,
      harness: "claude-code",
      sessionId: "s1",
      scope: "epic",
      id: "PRJ-1",
      repositoryRoot: cwd,
      launchDir: cwd,
      startedAt: "2026-12-06T14:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });
  }

  const stop = (deadlineMs: number) =>
    run(["hook", "mission-stop", "--deadline-ms", String(deadlineMs)], JSON.stringify({ session_id: "s1", hook_event_name: "Stop" }));

  /** Reading a named pipe that nothing writes to never returns, so a hook that reads the login cannot exit. */
  function putNamedPipeInPlaceOfLogin(): void {
    const login = join(home, "auth", "jira.json");
    mkdirSync(dirname(login), { recursive: true });
    expect(spawnSync("/usr/bin/mkfifo", [login]).status).toBe(0);
  }

  async function mcpCall(args: string[], tool: string): Promise<unknown> {
    const transport = new StdioClientTransport({ command: process.execPath, args, cwd, env, stderr: "ignore" });
    const client = new Client({ name: "saved-login-test", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
    await client.connect(transport);

    try {
      return (await client.callTool({ name: tool, arguments: {} })).structuredContent;
    } finally {
      await client.close();
      await transport.close();
    }
  }

  it("runs a Jira command through Atlassian's gateway under the login", async () => {
    await signedIn();

    const result = await run(["users", "get"]);

    expect(result).toMatchObject({ exitCode: 0, stderr: "" });
    expect(result.stdout).toContain("Ada");
    expect(received).toEqual([{ path: `${jira}/user/assignable/search`, authorization: "Bearer access-1" }]);
  }, 30_000);

  it("runs a Confluence command, renewing an expired login once for its requests", async () => {
    const login = await signedIn(-1);

    const result = await run(["tdd", "get", "123"]);

    expect(result).toMatchObject({ exitCode: 0, stderr: "" });
    expect(JSON.parse(result.stdout)).toMatchObject({ id: "123" });
    expect(new Set(received.map((request) => request.authorization))).toEqual(new Set(["Bearer access-2"]));
    expect(service.requests).toHaveLength(1);
    expect(savedAt(login)).toMatchObject({ generation: 2, login: "sealed-2" });
  }, 30_000);

  it("finishes and saves a renewal when the command has already failed", async () => {
    const login = await signedIn();
    served[`${jira}/issueLinkType`] = { status: 401, body: {} };
    served[`${jira}/issue/PRJ-1`] = { status: 404, body: { errorMessages: ["No such issue"] }, afterMs: 300 };
    service.answer((response) => void setTimeout(() => send(response, 200, renewedBody(2)), 1500));

    const result = await run(["ticket", "get", "PRJ-1"]);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("No such issue");
    expect(savedAt(login)).toMatchObject({ generation: 2, login: "sealed-2" });
  }, 30_000);

  it("reads mission status in the Stop hook, which keeps the session going", async () => {
    await signedIn();
    startMission();

    const result = await stop(15_000);

    expect(JSON.parse(result.stdout)).toMatchObject({ decision: "block" });
    expect(received.map((request) => request.authorization)).toContain("Bearer access-1");
  }, 30_000);

  it("saves a renewal that the Stop hook's deadline cuts short", async () => {
    const login = await signedIn(-1);
    startMission();
    service.answer((response) => void setTimeout(() => send(response, 200, renewedBody(2)), 2000));

    const result = await stop(500);

    expect(result).toMatchObject({ exitCode: 0, stdout: "" });
    expect(savedAt(login)).toMatchObject({ generation: 2, login: "sealed-2" });
  }, 30_000);

  it("serves Jira tools from the mcp command under the login", async () => {
    await signedIn();

    const result = await mcpCall(["--import", preload, binary, "mcp"], "users-get");

    expect(result).toMatchObject({ status: "success" });
    expect(received).toEqual([{ path: `${jira}/user/assignable/search`, authorization: "Bearer access-1" }]);
  }, 30_000);

  it("does not give the login to a program that starts the MCP server as a library", async () => {
    await signedIn();
    const program = join(cwd, "serve.mjs");
    writeFileSync(
      program,
      `import { StdioFlightRulesMcpTransport } from ${JSON.stringify(libraryMcp)};
await new StdioFlightRulesMcpTransport({ cwd: ${JSON.stringify(cwd)}, env: { ...process.env } }).serve();
`,
    );

    const result = await mcpCall(["--import", preload, program], "users-get");

    expect(result).toMatchObject({ status: "error", error: { name: "MissingJiraCredentialError" } });
    expect(received).toEqual([]);
  }, 30_000);

  it.each([
    ["subagent-status", { hook_event_name: "SubagentStart", session_id: "s1", agent_id: "a1", agent_type: "worker" }],
    [
      "mission-marker",
      {
        hook_event_name: "PostToolUse",
        session_id: "s1",
        tool_name: "Bash",
        tool_input: { command: "flight-rules mission start epic PRJ-1" },
        tool_response: {},
      },
    ],
  ])("never opens the login file in the %s hook", async (hook, payload) => {
    putNamedPipeInPlaceOfLogin();

    const result = await run(["hook", hook], JSON.stringify({ ...payload, cwd }));

    expect(result.exitCode).toBe(0);
    expect(existsSync(home) && readdirSync(home).some((entry) => entry !== "auth")).toBe(true);
    expect(received).toEqual([]);
  }, 30_000);
});
