import { execFile } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { epicBody, epicTitle, repositorySlug, sampleRepository } from "../breakdown.mjs";
import { FakeGitHub } from "../fake-github/fake-github.mjs";
import { SessionFolder } from "../session-folder.mjs";

const ticketBody = epicBody().replace("size: epic", "size: ticket");

let github;
let folder;

const flightRules = async (args, env = {}) => {
  const { stdout } = await promisify(execFile)(join(folder.bin, "flight-rules"), args, {
    cwd: folder.repository,
    env: { ...folder.environment(), ...env },
  });
  return stdout;
};

const flightRulesJson = async (args) => JSON.parse(await flightRules(args));

const createTicket = (title) => {
  const bodyFile = join(folder.temporary, "ticket.md");
  writeFileSync(bodyFile, ticketBody);
  return flightRules(["ticket", "create", "--title", title, "--body-file", bodyFile, "--epic-id", "1", "--repository", repositorySlug]);
};

describe("the built command against the fake GitHub", { timeout: 60_000 }, () => {
  beforeEach(async () => {
    github = await new FakeGitHub(sampleRepository).listen();
    github.repository.createIssue({ title: epicTitle, body: epicBody(), labels: ["epic"] });
    folder = new SessionFolder({ github: github.url });
  });

  afterEach(async () => {
    await github.close();
    rmSync(folder.root, { recursive: true, force: true });
  });

  it("reads the epic with a body in the layered format", async () => {
    const epic = await flightRulesJson(["epic", "get", "1"]);

    expect(epic.title).toBe(epicTitle);
    expect(epic.bodyValidation).toMatchObject({ ok: true });
  });

  it("creates a ticket, links it to the epic and blocks it by another", async () => {
    await createTicket("First");
    await createTicket("Second");
    await flightRules(["ticket", "block", "3", "--by", "2"]);

    expect(github.repository.snapshot().subIssues).toEqual([{ parent: 1, child: 2 }, { parent: 1, child: 3 }]);
    expect(github.repository.snapshot().blocks).toEqual([{ blocked: 3, blocker: 2 }]);
    expect(github.unknownRequests()).toEqual([]);
  });

  it("plans the epic's tickets into waves through GraphQL", async () => {
    await createTicket("First");
    await createTicket("Second");
    await flightRules(["ticket", "block", "3", "--by", "2"]);

    const plan = await flightRulesJson(["epic", "plan", "1"]);

    expect(plan.waves).toHaveLength(2);
    expect(github.requests.map(({ operation }) => operation)).toContain("graphql-epic");
  });

  it("edits a ticket's title, recorded as a write by command", async () => {
    await createTicket("First");

    await flightRules(["ticket", "edit", "2", "--title", "Renamed", "--body", ticketBody]);

    expect(github.repository.issues.get(2).title).toBe("Renamed");
    expect(github.requests.filter(({ operation }) => operation === "issue-edit")).toMatchObject([{ write: true, route: "command" }]);
  });

  it("records a call the fake does not know and fails the command", async () => {
    await expect(flightRules(["users", "get"])).rejects.toMatchObject({ code: 1 });

    expect(github.unknownRequests()).toMatchObject([{ method: "GET", status: 501 }]);
  });

  it("refuses a host other than api.github.com and reports it", async () => {
    writeFileSync(
      join(folder.repository, ".claude/flight-rules.local.md"),
      "---\ntracker: jira\njiraHost: made-up.atlassian.net\njiraProject: MADE\n---\n",
    );

    await expect(flightRules(["ticket", "get", "MADE-1"], { JIRA_EMAIL: "sample@example.com", JIRA_TOKEN: "made-up" })).rejects.toMatchObject({ code: 1 });

    expect(github.refusedHosts).toContainEqual({ host: "made-up.atlassian.net", route: "command" });
  });

  it("notes a command and its success in the command record", async () => {
    await createTicket("First");

    expect(folder.commands()).toEqual([{ operation: "ticket-create", failed: false }]);
  });

  it("notes a command that fails", async () => {
    await expect(flightRules(["ticket", "get", "99"])).rejects.toMatchObject({ code: 1 });

    expect(folder.commands()).toEqual([{ operation: "ticket-get", failed: true }]);
  });

  it("notes a command started from inside a script", async () => {
    const script = join(folder.temporary, "script.mjs");
    writeFileSync(script, 'import { execFileSync } from "node:child_process";\nexecFileSync("flight-rules", ["epic", "get", "1"]);\n');

    await promisify(execFile)(join(folder.bin, "node"), [script], { cwd: folder.repository, env: folder.environment() });

    expect(folder.commands()).toEqual([{ operation: "epic-get", failed: false }]);
  });

  it("records a write by the MCP server as a write by tool", async () => {
    const transport = new StdioClientTransport({
      command: join(folder.bin, "node"),
      args: [join(folder.plugin, "bin/flight-rules.mjs"), "mcp", "--cwd", folder.repository, "--tools", "tracker", "--allow-operation", "ticket-create"],
      cwd: folder.repository,
      env: folder.environment(),
      stderr: "pipe",
    });
    const client = new Client({ name: "breakdown-routes-test", version: "1.0.0" });

    try {
      await client.connect(transport);
      const created = await client.callTool({ name: "ticket-create", arguments: { title: "First", body: ticketBody, epicId: "1", repository: repositorySlug } });
      expect(created.structuredContent?.status).toBe("success");
    } finally {
      await client.close();
    }

    const writes = github.requests.filter(({ write }) => write);
    expect(writes.map(({ operation, route }) => `${operation} by ${route}`)).toEqual(["issue-create by tool", "sub-issue-link by tool"]);
    expect(folder.commands()).toEqual([]);
  });
});
