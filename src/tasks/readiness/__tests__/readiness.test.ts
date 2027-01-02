import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileAgentRegistry } from "../../../agents/agent-registry/agent-registry.js";
import { buildProgram } from "../../../cli/cli.js";
import { CodeWorkflows, WorkflowSchema } from "../readiness.schema.js";
import { createFlightRules } from "../../../flight-rules/flight-rules.js";
import { QaInstructionsFinder } from "../../qa-instructions/qa-instructions.js";
import type { TaskTracker } from "../../task-tracker/task-tracker.js";
import { NodeToolProbe } from "../../tool-probe/tool-probe.js";
import { RedactedProbeDiagnostics } from "../probe-diagnostics.js";
import { NodeRepositoryReadiness } from "../repository-readiness.js";
import { NodeWorkflowPreflight } from "../workflow-preflight.js";
import { createCheckCommand } from "../../commands/check/command.js";
import type { WorkflowEvidence } from "../readiness.schema.js";
import type { ReadinessCheck } from "../readiness.schema.js";
import type { GitHubAppIdentityCheck } from "../app-identity-check/github-app-identity-check.js";

const agents = new FileAgentRegistry().load(
  fileURLToPath(new URL("../../../../agents", import.meta.url)),
);
const config = {
  tracker: "github",
  repo: "acme/repo",
  defaultLabels: [],
  rfcStorage: "local",
} as const;
const directories: string[] = [];
const available = {
  state: "available",
  evidence: "Effective host policy and observed access for this scope",
} as const;
function directory(): string {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "fr-preflight-")));
  directories.push(path);
  return path;
}
function evidence(cwd: string): WorkflowEvidence {
  const context = {
    runId: "run",
    taskId: "task",
    cwd,
    repositoryRoot: cwd,
    baseRef: "main",
    skill: "execute-work",
    attempt: 1,
  };
  return {
    context,
    callerCapabilities: Object.fromEntries(
      ["shell", "network", "tracker.write", "git.write", "git.push", "edit", "evidence.write"].map(
        (capability) => [capability, available],
      ),
    ),
    workers: agents.map((agent) => ({
      registration: agent.frontmatter,
      runtime: {
        context,
        agent: agent.frontmatter.name,
        host: { name: "fixture", version: "1" },
        observedAt: "2026-10-13T00:00:00Z",
        spawn: available,
        ask: { state: "denied", evidence: "Unattended", remedy: "Return questions to caller" },
        permissions: Object.fromEntries(
          agent.frontmatter.capabilities.map((capability) => [capability, available]),
        ),
        limits: {
          maxConcurrent: 1,
          activeWorkers: 0,
          currentDepth: 0,
          maxDepth: 1,
          source: "Explicit fixture policy",
        },
      },
    })),
  };
}
function inputs() {
  const tracker: TaskTracker = {
    createEpic: vi.fn<TaskTracker["createEpic"]>(),
    getEpic: vi.fn<TaskTracker["getEpic"]>(),
    getEpicProgress: vi.fn<TaskTracker["getEpicProgress"]>(),
    getTicketStatus: vi.fn(),
    getTicketFormatSignals: vi.fn(),
    createTicket: vi.fn<TaskTracker["createTicket"]>(),
    getTicket: vi.fn<TaskTracker["getTicket"]>(),
    linkTicketToEpic: vi.fn<TaskTracker["linkTicketToEpic"]>(),
    getTicketEpicId: vi.fn<TaskTracker["getTicketEpicId"]>(),
    blockTicket: vi.fn<TaskTracker["blockTicket"]>(),
    unblockTicket: vi.fn<TaskTracker["unblockTicket"]>(),
    transitionTicket: vi.fn<TaskTracker["transitionTicket"]>(),
    closeEpic: vi.fn<TaskTracker["closeEpic"]>(),
    listTransitions: vi.fn<TaskTracker["listTransitions"]>(),
    addLabel: vi.fn<TaskTracker["addLabel"]>(),
    removeLabel: vi.fn<TaskTracker["removeLabel"]>(),
    updateEpicMetadata: vi.fn<TaskTracker["updateEpicMetadata"]>(),
    updateTicketMetadata: vi.fn<TaskTracker["updateTicketMetadata"]>(),
    updateTddMetadata: vi.fn<TaskTracker["updateTddMetadata"]>(),
    updateInitiativeMetadata: vi.fn<TaskTracker["updateInitiativeMetadata"]>(),
    updateEpicDescription: vi.fn<TaskTracker["updateEpicDescription"]>(),
    updateTicketDescription: vi.fn<TaskTracker["updateTicketDescription"]>(),
    updateInitiativeDescription: vi.fn<TaskTracker["updateInitiativeDescription"]>(),
    createInitiative: vi.fn<TaskTracker["createInitiative"]>(),
    getInitiative: vi.fn<TaskTracker["getInitiative"]>(),
    linkEpicToInitiative: vi.fn<TaskTracker["linkEpicToInitiative"]>(),
    createTechnicalDesign: vi.fn<TaskTracker["createTechnicalDesign"]>(),
    updateTechnicalDesign: vi.fn<TaskTracker["updateTechnicalDesign"]>(),
    getTechnicalDesign: vi.fn<TaskTracker["getTechnicalDesign"]>(),
    addComment: vi.fn<TaskTracker["addComment"]>(),
    addTechnicalDesignComment: vi.fn<TaskTracker["addTechnicalDesignComment"]>(),
    assertTechnicalDesignAttachments: vi.fn<TaskTracker["assertTechnicalDesignAttachments"]>(),
    addTechnicalDesignAttachment: vi.fn<TaskTracker["addTechnicalDesignAttachment"]>(),
    addAttachment: vi.fn<TaskTracker["addAttachment"]>(),
    getUsers: vi.fn<TaskTracker["getUsers"]>(),
    ping: vi.fn<TaskTracker["ping"]>().mockResolvedValue(undefined),
  };
  return {
    config: () => ({ ...config, defaultLabels: [] }),
    configPath: () => "/nonexistent/config.md",
    tracker: () => tracker,
    probe: { probe: vi.fn().mockResolvedValue([]) },
    finder: new QaInstructionsFinder(),
  };
}
function checkout(): string {
  const cwd = directory();
  execFileSync("git", ["init", "-q", "-b", "main", cwd]);
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "--allow-empty",
      "-qm",
      "fixture",
    ],
    { cwd },
  );
  const remote = directory();
  execFileSync("git", ["init", "--bare", "-q", remote]);
  execFileSync("git", ["remote", "add", "origin", remote], { cwd });
  return cwd;
}
function checkCommand(
  kind: string,
  cwd: string,
  request = inputs(),
  env = { GITHUB_TOKEN: "token" },
) {
  const checker = new NodeRepositoryReadiness({ cwd, env: { ...process.env, ...env } });
  if (kind === "standalone")
    return createCheckCommand(
      request.config,
      request.tracker,
      request.configPath,
      () => request.probe,
      () => request.finder,
      () => checker,
    );
  const core = createFlightRules({ cwd, env });
  vi.spyOn(core, "readiness").mockReturnValue(checker);
  vi.spyOn(core, "probe").mockReturnValue(request.probe);
  const program = buildProgram(
    request.tracker,
    request.config,
    () => core.prHost(),
    request.configPath,
    core,
  );
  const command = program.commands.find((item) => item.name() === "check");
  if (command === undefined) throw new Error("Missing check command");
  return command;
}
afterEach(() => {
  vi.restoreAllMocks();
  for (const path of directories.splice(0)) {
    chmodSync(path, 0o755);
    rmSync(path, { recursive: true, force: true });
  }
});

describe("probe diagnostics", () => {
  it.each([
    [{ code: "ENOENT" }, "MISSING_TOOL"],
    [{ status: 401, message: "Unauthorized" }, "AUTHENTICATION"],
    [{ status: 403, message: "Forbidden" }, "PERMISSION_DENIED"],
    [{ code: "EPERM", message: "Denied by policy" }, "PERMISSION_DENIED"],
    [{ code: "ECONNREFUSED", message: "Connection refused" }, "NETWORK"],
    [{ cause: { code: "ENOTFOUND" }, message: "fetch failed" }, "NETWORK"],
    [{ status: 503, message: "Unavailable" }, "NETWORK"],
    [{ killed: true, message: "Command failed" }, "TIMEOUT"],
    [new DOMException("Probe timed out", "TimeoutError"), "TIMEOUT"],
    [new Error("Unexpected failure"), "UNKNOWN"],
  ])("classifies %j as %s", (error, code) => {
    const result = new RedactedProbeDiagnostics({ env: {} }).failure("probe", error, true);
    expect(result).toMatchObject({ ok: false, required: true, code, remedy: expect.any(String) });
    if (code === "NETWORK") expect(result.remedy).toContain("does not establish sandbox denial");
  });
  it("redacts a JWT and a PEM private key block but keeps surrounding text", () => {
    const diagnostics = new RedactedProbeDiagnostics({ env: { FLIGHT_RULES_GITHUB_APP_TOKEN: "app-token-value" } });
    const jwt = "eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOiIxMjMifQ.c2lnbmF0dXJl-_x";
    const pem = "-----BEGIN RSA PRIVATE KEY-----\nabc\ndef\n-----END RSA PRIVATE KEY-----";
    const result = diagnostics.failure(
      "probe",
      new Error(`before ${jwt} mid ${pem} after ghs_installed app-token-value`),
      true,
    );
    expect(result.detail).not.toMatch(/eyJ|abc|BEGIN|ghs_installed|app-token-value/);
    expect(result.detail).toContain("before [REDACTED] mid [REDACTED] after");
  });
  it("redacts a PEM private key block that has no END line", () => {
    const diagnostics = new RedactedProbeDiagnostics({ env: {} });
    const result = diagnostics.failure("probe", new Error("key -----BEGIN PRIVATE KEY-----\nabcdef123\nghijkl456"), true);
    expect(result.detail).not.toMatch(/BEGIN|abcdef123|ghijkl456/);
    expect(result.detail).toContain("key [REDACTED]");
  });
  it("redacts known secrets, URL credentials, authorization values and token query parameters", () => {
    const diagnostics = new RedactedProbeDiagnostics({
      env: { GITHUB_TOKEN: "my+secret", JIRA_API_KEY: "jira-secret" },
    });
    const result = diagnostics.failure(
      "probe",
      new Error(
        "my+secret my%2Bsecret jira-secret https://user:password@host/x?token=unknown Authorization: Basic dXNlcjpwYXNz Bearer unknown-token ghp_abcdef",
      ),
      true,
    );
    expect(result.detail).not.toMatch(
      /my\+secret|my%2Bsecret|jira-secret|password|unknown-token|dXNlcjpwYXNz|ghp_abcdef|token=unknown/,
    );
    expect(result.detail).toContain("[REDACTED]");
  });
});

describe("workflow readiness", () => {
  it("reports a denied QA instruction read without dropping the checks/ok report", async () => {
    const cwd = directory();
    const request = inputs();
    vi.spyOn(request.finder, "discover").mockImplementation(() => {
      throw Object.assign(new Error("QA read denied"), { code: "EACCES" });
    });
    const report = await new NodeRepositoryReadiness({
      cwd,
      env: { GITHUB_TOKEN: "token" },
    }).inspect({ ...request, options: { workflow: "verify-ticket" } });
    expect(report.ok).toBe(false);
    expect(report.checks.find((check) => check.name === "qa-instructions")).toMatchObject({
      code: "PERMISSION_DENIED",
      required: true,
    });
  });
  describe.each(["standalone", "operation-backed"])("%s CLI", (kind) => {
    it.each(WorkflowSchema.options)("checks %s without a runtime file", async (workflow) => {
      const cwd = checkout();
      writeFileSync(join(cwd, "QA.md"), "Exercise the fixture application.");
      const files = readdirSync(cwd, { recursive: true }).sort();
      const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
      await checkCommand(kind, cwd).parseAsync(["--workflow", workflow], { from: "user" });
      const report = JSON.parse(String(output.mock.calls[0]?.[0]));
      expect(report).toMatchObject({ ok: true, scope: "workflow", workflow });
      expect(report.checks).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: expect.stringMatching(/^(host:|dispatch:)/) }),
        ]),
      );
      expect(readdirSync(cwd, { recursive: true }).sort()).toEqual(files);
    });

    it("rejects the removed runtime-file option before probing", async () => {
      const request = inputs();
      vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      await expect(
        checkCommand(kind, directory(), request).parseAsync(
          ["--workflow", "break-down-work", "--runtime-file", "runtime.json"],
          { from: "user" },
        ),
      ).rejects.toMatchObject({ code: "commander.unknownOption" });
      expect(request.probe.probe).not.toHaveBeenCalled();
    });

    it.each([
      { status: 401, code: "AUTHENTICATION" },
      { status: 403, code: "PERMISSION_DENIED" },
      { status: 503, code: "NETWORK" },
    ])("reports real $code failures without host evidence", async ({ status, code }) => {
      const request = inputs();
      vi.spyOn(request.tracker(), "ping").mockRejectedValue(
        Object.assign(new Error("secret-token rejected"), { status }),
      );
      const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
      await expect(
        checkCommand(kind, directory(), request, { GITHUB_TOKEN: "secret-token" }).parseAsync(
          ["--workflow", "break-down-work"],
          { from: "user" },
        ),
      ).rejects.toThrow("check failed");
      const serialized = String(output.mock.calls[0]?.[0]);
      expect(JSON.parse(serialized)).toMatchObject({
        ok: false,
        checks: expect.arrayContaining([
          expect.objectContaining({ name: "reachable", ok: false, code }),
        ]),
      });
      expect(serialized).not.toContain("secret-token");
    });
  });

  it("keeps the environment checks/ok contract without claiming workflow readiness", async () => {
    const checker = new NodeRepositoryReadiness({
      cwd: directory(),
      env: { GITHUB_TOKEN: "token" },
    });
    const report = await checker.inspect(inputs());
    expect(report).toMatchObject({
      tracker: "github",
      repo: "acme/repo",
      ok: true,
      scope: "environment",
    });
    expect(report.checks.map((check) => check.name)).toEqual([
      "config",
      "credentials",
      "reachable",
      "qa-instructions",
    ]);
    expect(report.checks.find((check) => check.name === "qa-instructions")?.required).toBe(false);
  });
  it("runs workflow environment checks without claiming host capabilities", async () => {
    const checker = new NodeRepositoryReadiness({
      cwd: directory(),
      env: { GITHUB_TOKEN: "token" },
    });
    const report = await checker.inspect({ ...inputs(), options: { workflow: "break-down-work" } });
    expect(report).toMatchObject({ ok: true, scope: "workflow", workflow: "break-down-work" });
    expect(report.checks.map((check) => check.name)).toEqual([
      "config",
      "credentials",
      "reachable",
      "qa-instructions",
    ]);
  });
  it.each(["available", "unknown", "denied"] as const)(
    "preserves optional SDK evidence with %s tracker access",
    async (state) => {
      const cwd = directory();
      const observed = evidence(cwd);
      if (state !== "available")
        observed.callerCapabilities["tracker.write"] = {
          state,
          evidence: "Explicit adapter observation",
          remedy: "Resolve tracker access through the host",
        };
      const report = await new NodeRepositoryReadiness({
        cwd,
        env: { GITHUB_TOKEN: "token" },
      }).inspect({
        ...inputs(),
        options: { workflow: "break-down-work", evidence: observed },
      });
      expect(report.ok).toBe(state === "available");
      expect(report.checks).toContainEqual(
        expect.objectContaining({ name: "host:tracker.write", ok: state === "available" }),
      );
    },
  );
  it("uses injected cwd/environment and notices subsequent credential changes", async () => {
    const cwd = directory();
    writeFileSync(join(cwd, "QA.md"), "Local QA instructions");
    const env: Record<string, string | undefined> = { GITHUB_TOKEN: "scoped-token" };
    const checker = createFlightRules({ cwd, env }).readiness();
    const request = inputs();
    const first = await checker.inspect(request);
    expect(first.checks.find((check) => check.name === "qa-instructions")?.detail).toContain(cwd);
    env.GITHUB_TOKEN = undefined;
    const second = await checker.inspect(request);
    expect(second.checks.find((check) => check.name === "credentials")?.ok).toBe(false);
  });
  it("bounds tracker reachability and passes cancellation to the backend", async () => {
    let signal: AbortSignal | undefined;
    const checker = new NodeRepositoryReadiness({
      cwd: directory(),
      env: { GITHUB_TOKEN: "token" },
      timeoutMs: 10,
    });
    const request = inputs();
    vi.spyOn(request.tracker(), "ping").mockImplementation((options) => {
      signal = options?.signal;
      return new Promise(() => {});
    });
    const report = await checker.inspect(request);
    expect(report.checks.find((check) => check.name === "reachable")).toMatchObject({
      ok: false,
      code: "TIMEOUT",
    });
    expect(signal?.aborted).toBe(true);
  });
  it("redacts tracker errors and distinguishes auth from connectivity", async () => {
    const checker = new NodeRepositoryReadiness({
      cwd: directory(),
      env: { GITHUB_TOKEN: "secret-token" },
    });
    const request = inputs();
    vi.spyOn(request.tracker(), "ping").mockRejectedValue(
      Object.assign(new Error("secret-token rejected"), { status: 401 }),
    );
    const report = await checker.inspect(request);
    expect(report.checks.find((check) => check.name === "reachable")).toMatchObject({
      code: "AUTHENTICATION",
    });
    expect(JSON.stringify(report)).not.toContain("secret-token");
  });
  it("requires QA instructions only for the QA workflow and keeps non-code push entitlement optional", async () => {
    const cwd = directory();
    const checker = new NodeRepositoryReadiness({ cwd, env: { GITHUB_TOKEN: "token" } });
    const request = inputs();
    const report = await checker.inspect({
      ...request,
      options: { workflow: "verify-ticket" },
    });
    expect(report.ok).toBe(false);
    expect(report.checks.find((check) => check.name === "qa-instructions")?.required).toBe(true);
    expect(request.probe.probe).toHaveBeenCalledWith({
      repo: "acme/repo",
      qaInstructionsFound: true,
      githubRequired: true,
      pushRequired: false,
    });
  });
  describe("remediate-review workflow", () => {
    const appExec = (file: string, args: readonly string[]) => {
      const done = (stdout: string) => Promise.resolve({ stdout, stderr: "" });
      if (file === "gh" && args[0] === "--version") return done("gh version 2.99.0 (2026-09-01)\n");
      if (file === "gh" && args[0] === "auth") return done("Logged in to github.com\n");
      if (file === "gh" && args[0] === "api") return done("null\n");
      return Promise.reject({ code: "ENOENT", message: "not found" });
    };
    const inspect = async (failTracker = false) => {
      const cwd = checkout();
      const request = inputs();
      if (failTracker) request.tracker().ping = vi.fn().mockRejectedValue(new Error("unreachable"));
      return new NodeRepositoryReadiness({ cwd, env: { GITHUB_TOKEN: "token" } }).inspect({
        ...request,
        probe: new NodeToolProbe({ env: {}, execFileFn: appExec }),
        options: { workflow: "remediate-review" },
      });
    };
    it("passes without push entitlement or QA tools", async () => {
      const report = await inspect();
      const byName = (name: string) => report.checks.find((check) => check.name === name);
      expect(report).toMatchObject({ ok: true, scope: "workflow", workflow: "remediate-review" });
      expect(byName("tools:gh-push")).toMatchObject({ ok: false, required: false });
      expect(byName("tools:playwright-cli")).toMatchObject({ ok: false, required: false });
      expect(byName("tools:ffmpeg")).toMatchObject({ ok: false, required: false });
      expect(byName("tools:gh")).toMatchObject({ ok: true, required: true });
      expect(byName("tools:gh-auth")).toMatchObject({ ok: true, required: true });
    });
    it("fails when the tracker is unreachable", async () => {
      expect((await inspect(true)).ok).toBe(false);
    });
    it("fails when credentials are missing", async () => {
      const request = inputs();
      const report = await new NodeRepositoryReadiness({ cwd: checkout(), env: {} }).inspect({
        ...request,
        probe: new NodeToolProbe({ env: {}, execFileFn: appExec }),
        options: { workflow: "remediate-review" },
      });
      expect(report.ok).toBe(false);
    });
  });
  describe("app identity", () => {
    const fakeIdentityCheck = (
      actingAsApp: boolean,
      checks: ReadinessCheck[],
    ): GitHubAppIdentityCheck & { inspect: ReturnType<typeof vi.fn> } => ({
      actingAsApp: () => actingAsApp,
      inspect: vi.fn().mockResolvedValue(checks),
    });
    const failing: ReadinessCheck = {
      name: "identity:token",
      ok: false,
      required: true,
      detail: "could not mint",
    };

    it("adds the identity checks after the tracker checks and fails ok when one fails", async () => {
      const identity = fakeIdentityCheck(true, [failing]);
      const report = await new NodeRepositoryReadiness({
        cwd: directory(),
        env: {},
        getIdentityCheck: () => identity,
      }).inspect(inputs());
      expect(identity.inspect).toHaveBeenCalledWith("acme/repo", { timeoutMs: 10_000 });
      expect(report.checks.map((check) => check.name)).toEqual([
        "config",
        "credentials",
        "reachable",
        "qa-instructions",
        "identity:token",
      ]);
      expect(report.ok).toBe(false);
    });

    it("passes credentials without GITHUB_TOKEN as the app", async () => {
      const report = await new NodeRepositoryReadiness({
        cwd: directory(),
        env: {},
        getIdentityCheck: () => fakeIdentityCheck(true, []),
      }).inspect(inputs());
      expect(report.checks.find((check) => check.name === "credentials")).toMatchObject({
        ok: true,
        detail: "present",
      });
    });

    it("still requires GITHUB_TOKEN when the owner acts", async () => {
      const identity = fakeIdentityCheck(false, []);
      const report = await new NodeRepositoryReadiness({
        cwd: directory(),
        env: {},
        getIdentityCheck: () => identity,
      }).inspect(inputs());
      expect(report.checks.find((check) => check.name === "credentials")).toMatchObject({
        ok: false,
        detail: "not set: GITHUB_TOKEN",
      });
    });

    it("reports exactly what it does with no identity configured", async () => {
      const withNone = await new NodeRepositoryReadiness({
        cwd: directory(),
        env: { GITHUB_TOKEN: "token" },
        getIdentityCheck: () => fakeIdentityCheck(false, []),
      }).inspect(inputs());
      const without = await new NodeRepositoryReadiness({
        cwd: directory(),
        env: { GITHUB_TOKEN: "token" },
      }).inspect(inputs());
      expect(JSON.stringify(withNone)).toBe(JSON.stringify(without));
    });

    it("asks the tool probe to skip the push probe only as the app", async () => {
      const asApp = inputs();
      await new NodeRepositoryReadiness({
        cwd: directory(),
        env: {},
        getIdentityCheck: () => fakeIdentityCheck(true, []),
      }).inspect(asApp);
      expect(asApp.probe.probe).toHaveBeenCalledWith(expect.objectContaining({ skipPushProbe: true }));

      const asOwner = inputs();
      await new NodeRepositoryReadiness({
        cwd: directory(),
        env: { GITHUB_TOKEN: "token" },
        getIdentityCheck: () => fakeIdentityCheck(false, []),
      }).inspect(asOwner);
      expect(asOwner.probe.probe).toHaveBeenCalledWith(
        expect.not.objectContaining({ skipPushProbe: expect.anything() }),
      );
    });

    it("still runs and requires tools:gh-auth as the app, because raw gh runs as the owner", async () => {
      const calls: string[] = [];
      const exec = (file: string, args: readonly string[]) => {
        calls.push(`${file} ${args.join(" ")}`);
        const done = (stdout: string) => Promise.resolve({ stdout, stderr: "" });
        if (file === "gh" && args[0] === "--version") return done("gh version 2.99.0 (2026-09-01)\n");
        if (file === "gh" && args[0] === "auth") return done("Logged in to github.com\n");
        return Promise.reject({ code: "ENOENT", message: "not found" });
      };
      const report = await new NodeRepositoryReadiness({
        cwd: checkout(),
        env: {},
        getIdentityCheck: () => fakeIdentityCheck(true, []),
      }).inspect({
        ...inputs(),
        probe: new NodeToolProbe({ env: {}, execFileFn: exec }),
        options: { workflow: "remediate-review" },
      });
      expect(report.checks.find((check) => check.name === "tools:gh-auth")).toMatchObject({
        ok: true,
        required: true,
      });
      expect(report.checks.some((check) => check.name === "tools:gh-push")).toBe(false);
      expect(calls.some((call) => call.startsWith("gh auth"))).toBe(true);
      expect(calls.some((call) => call.startsWith("gh api"))).toBe(false);
    });

    it("reports a half-configured identity as a credentials failure", async () => {
      const report = await new NodeRepositoryReadiness({
        cwd: directory(),
        env: {},
        getIdentityCheck: () => {
          throw new Error("GitHub App identity is partly configured; also set githubAppId");
        },
      }).inspect(inputs());
      expect(report.ok).toBe(false);
      expect(report.checks.find((check) => check.name === "credentials")).toMatchObject({
        ok: false,
        code: "CONFIGURATION",
      });
    });
  });
  it("returns a redacted config failure as checks/ok", async () => {
    const checker = new NodeRepositoryReadiness({
      cwd: directory(),
      env: { GITHUB_TOKEN: "secret-token" },
    });
    const report = await checker.inspect({
      ...inputs(),
      config: () => {
        throw new Error("Invalid secret-token");
      },
    });
    expect(report).toMatchObject({
      tracker: null,
      repo: null,
      ok: false,
      checks: [{ name: "config", code: "CONFIGURATION" }],
    });
    expect(JSON.stringify(report)).not.toContain("secret-token");
  });
});

describe("Jira token file readiness", () => {
  async function entriesFor(tracker: "jira" | "github", tokenFile: string | undefined) {
    const report = await new NodeRepositoryReadiness({
      cwd: directory(),
      env: { JIRA_OAUTH_TOKEN_FILE: tokenFile },
    }).inspect({ ...inputs(), config: () => ({ ...config, tracker, defaultLabels: [] }) });
    return report.checks.filter((check) => check.name === "jira:token-file-mode");
  }

  function openTokenFile(): string {
    const tokenFile = join(directory(), "token");
    writeFileSync(tokenFile, "token\n");
    chmodSync(tokenFile, 0o644);
    return tokenFile;
  }

  it("adds one advisory entry for a Jira tracker with a token file", async () => {
    expect(await entriesFor("jira", openTokenFile())).toEqual([
      expect.objectContaining({ ok: false, required: false, code: "PERMISSION_DENIED" }),
    ]);
  });

  it.each([
    ["no variable", undefined],
    ["a blank variable", "  "],
  ])("adds no entry for %s", async (_, tokenFile) => {
    expect(await entriesFor("jira", tokenFile)).toEqual([]);
  });

  it("adds no entry for a GitHub tracker", async () => {
    expect(await entriesFor("github", openTokenFile())).toEqual([]);
  });
});

describe("Jira sign-in readiness", () => {
  const cloudId = "11111111-2222-4333-8444-555555555555";
  const site = "acme.atlassian.net";
  const tenantInfo = `https://${site}/_edge/tenant_info`;

  function answerTenantInfo(answer: () => Promise<Response>) {
    const fake = vi.fn((url: string) =>
      url === tenantInfo ? answer() : Promise.reject(new Error(`unexpected request to ${url}`)),
    );
    vi.stubGlobal("fetch", fake);
    return fake;
  }

  function tokenFileHolding(token: string): string {
    const tokenFile = join(directory(), "secret-file");
    writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 });
    return tokenFile;
  }

  function inspect(env: Record<string, string | undefined>, request = inputs()) {
    return new NodeRepositoryReadiness({ cwd: directory(), env }).inspect({
      ...request,
      config: () => ({ ...config, tracker: "jira" as const, jiraHost: site, jiraEmail: "me@example.test", defaultLabels: [] }),
    });
  }

  function refusing(error: () => Error) {
    const request = inputs();
    vi.spyOn(request.tracker(), "ping").mockImplementation(() => Promise.reject(error()));
    return request;
  }

  beforeEach(() => {
    answerTenantInfo(() => Promise.resolve(Response.json({ cloudId })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["JIRA_TOKEN", "API token"],
    ["JIRA_API_TOKEN", "API token"],
    ["JIRA_API_KEY", "API token"],
    ["JIRA_OAUTH_TOKEN", "OAuth token"],
    ["JIRA_OAUTH_TOKEN_FILE", "OAuth token"],
  ])("names the sign-in held in %s without its value", async (variable, method) => {
    const value = variable === "JIRA_OAUTH_TOKEN_FILE" ? tokenFileHolding("made-up-value") : "made-up-value";
    const report = await inspect({ [variable]: value, JIRA_CLOUD_ID: cloudId });

    expect(report.checks.find((check) => check.name === "credentials")?.detail).toBe(
      `present — Jira sign-in: ${method}, from ${variable}`,
    );
    expect(JSON.stringify(report)).not.toContain("made-up-value");
  });

  it("names the sign-in beside what it lacks", async () => {
    const report = await inspect({ JIRA_OAUTH_TOKEN: "made-up-value" });

    expect(report.checks.find((check) => check.name === "credentials")?.detail).toBe(
      "not set: JIRA_CLOUD_ID (or jiraCloudId in the config) — Jira sign-in: OAuth token, from JIRA_OAUTH_TOKEN",
    );
  });

  it("hides a token read from a file, before and after it is renewed, when Jira repeats it", async () => {
    const tokenFile = tokenFileHolding("made-up,first");
    const request = refusing(() => {
      writeFileSync(tokenFile, "made-up-second\n");
      return new Error("rejected made-up,first then made-up-second, sent as Bearer made-up,first");
    });
    const report = await inspect({ JIRA_OAUTH_TOKEN_FILE: tokenFile, JIRA_CLOUD_ID: cloudId }, request);

    expect(report.checks.find((check) => check.name === "reachable")?.detail).toBe(
      "rejected [REDACTED] then [REDACTED], sent as Bearer [REDACTED]",
    );
    expect(JSON.stringify(report)).not.toMatch(/made-up|first|second/);
  });

  it("advises on both an expired token and missing scopes for a 401 under OAuth", async () => {
    const request = refusing(() => Object.assign(new Error("Unauthorized"), { status: 401 }));
    const report = await inspect({ JIRA_OAUTH_TOKEN: "made-up-value", JIRA_CLOUD_ID: cloudId }, request);

    const remedy = report.checks.find((check) => check.name === "reachable")?.remedy;
    expect(remedy).toMatch(/expired/);
    expect(remedy).toMatch(/scope/);
  });

  it("keeps the general advice for a 401 under an API token", async () => {
    const request = refusing(() => Object.assign(new Error("Unauthorized"), { status: 401 }));
    const report = await inspect({ JIRA_TOKEN: "made-up-value" }, request);

    expect(report.checks.find((check) => check.name === "reachable")?.remedy).not.toMatch(/scope/);
  });

  it("warns without failing when the cloud id belongs to another site", async () => {
    answerTenantInfo(() => Promise.resolve(Response.json({ cloudId: "99999999-2222-4333-8444-555555555555" })));
    const report = await inspect({ JIRA_OAUTH_TOKEN: "made-up-value", JIRA_CLOUD_ID: cloudId });

    expect(report.checks.find((check) => check.name === "jira:cloud-id")).toMatchObject({
      ok: false,
      required: false,
      detail: `the cloud id belongs to another site than ${site}`,
    });
    expect(report.ok).toBe(true);
  });

  it("asks the site nothing under an API token", async () => {
    const fake = answerTenantInfo(() => Promise.resolve(Response.json({ cloudId })));
    const report = await inspect({ JIRA_TOKEN: "made-up-value" });

    expect(fake).not.toHaveBeenCalled();
    expect(report.checks.map((check) => check.name)).not.toContain("jira:cloud-id");
  });
});

describe("read-only workflow probes", () => {
  it("checks a linked worktree without supplied repository context", async () => {
    const main = checkout();
    const cwd = join(directory(), "linked");
    execFileSync("git", ["worktree", "add", "-q", "-b", "linked", cwd], { cwd: main });
    const checks = await new NodeWorkflowPreflight({ cwd, env: process.env }).inspect(
      "execute-wave",
    );
    expect(checks.every((check) => check.ok)).toBe(true);
    expect(checks).toContainEqual(expect.objectContaining({ name: "local:git-write", ok: true }));
  });
  it.each(["execute-wave", "orchestrate"] as const)(
    "reports an optional pnpm store check for %s only",
    async (workflow) => {
      const cwd = checkout();
      const wave = await new NodeWorkflowPreflight({ cwd, env: process.env }).inspect(workflow);
      expect(wave).toContainEqual(
        expect.objectContaining({ name: "local:pnpm-store-filesystem", ok: true, required: false }),
      );
      const work = await new NodeWorkflowPreflight({ cwd, env: process.env }).inspect("execute-work");
      expect(work.map((check) => check.name)).not.toContain("local:pnpm-store-filesystem");
    },
  );
  it("still fails a missing Git remote without host evidence", async () => {
    const cwd = checkout();
    execFileSync("git", ["remote", "remove", "origin"], { cwd });
    const checks = await new NodeWorkflowPreflight({ cwd, env: process.env }).inspect(
      "execute-work",
    );
    expect(checks).toContainEqual(
      expect.objectContaining({ name: "git:remote-read", ok: false, required: true }),
    );
  });
  it.each(["permissions", "spawn", "limits"] as const)(
    "preserves opt-in SDK checks when worker %s are unverified",
    async (kind) => {
      const cwd = directory();
      const observed = evidence(cwd);
      const worker = observed.workers.find((item) => item.registration.name === "research-agent");
      if (!worker) throw new Error("missing worker");
      if (kind === "permissions") delete worker.runtime.permissions.read;
      if (kind === "spawn")
        worker.runtime.spawn = {
          state: "unknown",
          evidence: "Not exposed",
          remedy: "Use a supported parent context",
        };
      if (kind === "limits") worker.runtime.limits.maxConcurrent = null;
      const checks = await new NodeWorkflowPreflight({ cwd, env: {} }).inspect(
        "break-down-work",
        observed,
      );
      expect(checks.find((check) => check.name === "dispatch:research-agent")).toMatchObject({
        ok: false,
        code:
          kind === "permissions"
            ? "CAPABILITY_UNKNOWN"
            : kind === "spawn"
              ? "DISPATCH_UNAVAILABLE"
              : "LIMITS_UNKNOWN",
      });
    },
  );

  it("reports a denied local directory without host evidence", async () => {
    const cwd = directory();
    chmodSync(cwd, 0o555);
    const checks = await new NodeWorkflowPreflight({ cwd, env: process.env }).inspect(
      "execute-work",
    );
    expect(checks.find((check) => check.name === "local:workspace-write")).toMatchObject({
      ok: false,
      code: "PERMISSION_DENIED",
    });
  });
  it("checks actual local remote and write observations without mutating either repository", async () => {
    const cwd = directory();
    const remote = directory();
    execFileSync("git", ["init", "-q", "-b", "main", cwd]);
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--allow-empty",
        "-qm",
        "fixture",
      ],
      { cwd },
    );
    execFileSync("git", ["init", "--bare", "-q", remote]);
    execFileSync("git", ["remote", "add", "origin", remote], { cwd });
    const before = readFileSync(join(cwd, ".git/config"), "utf8");
    const files = readdirSync(cwd, { recursive: true }).sort();
    const checks = await new NodeWorkflowPreflight({ cwd, env: process.env }).inspect(
      "execute-work",
    );
    expect(checks.every((check) => check.ok)).toBe(true);
    expect(checks.find((check) => check.name === "git:remote-read")?.detail).toContain(
      "does not test push",
    );
    expect(readdirSync(cwd, { recursive: true }).sort()).toEqual(files);
    expect(readFileSync(join(cwd, ".git/config"), "utf8")).toBe(before);
    expect(execFileSync("git", ["ls-remote", "origin"], { cwd, encoding: "utf8" })).toBe("");
  });
  it.each(["unknown", "denied"] as const)("stops for %s caller write capability", async (state) => {
    const cwd = directory();
    const observed = evidence(cwd);
    observed.callerCapabilities["tracker.write"] = {
      state,
      evidence: "No approved tracker write",
      remedy: "Establish scoped tracker access",
    };
    const checks = await new NodeWorkflowPreflight({ cwd, env: {} }).inspect(
      "break-down-work",
      observed,
    );
    expect(checks.find((check) => check.name === "host:tracker.write")).toMatchObject({
      ok: false,
      code: state === "unknown" ? "CAPABILITY_UNKNOWN" : "CAPABILITY_DENIED",
    });
  });
  it("rejects evidence for another directory and worker nesting exhaustion", async () => {
    const cwd = directory();
    const checker = new NodeWorkflowPreflight({ cwd, env: {} });
    expect(
      (await checker.inspect("break-down-work", evidence(directory()))).find(
        (check) => check.name === "host:context",
      )?.ok,
    ).toBe(false);
    const observed = evidence(cwd);
    for (const worker of observed.workers) worker.runtime.limits.currentDepth = 1;
    expect(
      (await checker.inspect("break-down-work", observed)).find(
        (check) => check.name === "dispatch:research-agent",
      ),
    ).toMatchObject({ ok: false, code: "DEPTH_EXCEEDED" });
  });
  it("bounds a real stalled tool and respects its injected working directory/environment", async () => {
    const cwd = directory();
    const bin = join(cwd, "bin");
    mkdirSync(bin);
    const gh = join(bin, "gh");
    writeFileSync(gh, `#!${process.execPath}\nsetInterval(() => {}, 1000)\n`, { mode: 0o755 });
    const checks = await new NodeToolProbe({ cwd, env: { PATH: bin }, timeoutMs: 30 }).probe({
      repo: "acme/repo",
      qaInstructionsFound: false,
    });
    expect(checks.filter((check) => check.name.startsWith("tools:gh"))).toMatchObject([
      { code: "TIMEOUT" },
      { code: "TIMEOUT" },
      { code: "TIMEOUT" },
    ]);
    writeFileSync(
      gh,
      `#!${process.execPath}\nif (process.cwd() !== ${JSON.stringify(cwd)} || process.env.SCOPED !== 'yes') process.exit(1);\nconsole.log(process.argv[2] === '--version' ? 'gh version 2.99.0' : process.argv[2] === 'api' ? 'true' : 'authenticated')\n`,
    );
    const scoped = await new NodeToolProbe({
      cwd,
      env: { PATH: bin, SCOPED: "yes" },
      timeoutMs: 1000,
    }).probe({ repo: "acme/repo", qaInstructionsFound: false });
    expect(
      scoped.filter((check) => check.name.startsWith("tools:gh")).every((check) => check.ok),
    ).toBe(true);
  });
});

describe("CodeWorkflows", () => {
  it.each(["execute-work", "execute-wave", "orchestrate"] as const)(
    "treats %s as code",
    (workflow) => {
      expect(CodeWorkflows.includes(workflow)).toBe(true);
    },
  );
  it.each(["break-down-work", "reproduce-bug", "verify-ticket", "remediate-review"] as const)(
    "does not treat %s as code",
    (workflow) => {
      expect(CodeWorkflows.includes(workflow)).toBe(false);
    },
  );
  it("does not treat an absent workflow as code", () => {
    expect(CodeWorkflows.includes(undefined)).toBe(false);
  });
});
