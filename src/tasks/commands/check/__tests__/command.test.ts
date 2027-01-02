import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCheckCommand } from "../command.js";
import { ConfigSchema, type Config } from "../../../../shared/config.js";
import type { TaskTracker } from "../../../task-tracker/task-tracker.js";
import { NodeToolProbe } from "../../../tool-probe/tool-probe.js";
import type { ToolCheck, ToolProbe } from "../../../tool-probe/tool-probe.js";
import { QaInstructionsFinder } from "../../../qa-instructions/qa-instructions.js";
import { FlightRulesHome } from "../../../../shared/flight-rules-home/flight-rules-home.js";
import { FileTicketShapeStore } from "../../../ticket-shape/file-ticket-shape-store.js";
import { buildProgram } from "../../../../cli/cli.js";
import { createFlightRules } from "../../../../flight-rules/flight-rules.js";
import { GhCliGitHubLogin } from "../../../../github-login/gh-cli-github-login.js";
import { installFakeGh } from "../../../../github-login/__tests__/fake-gh.js";
import { NodeRepositoryReadiness } from "../../../readiness/repository-readiness.js";

const config: Config = {
  tracker: "github",
  repo: "acme/proj",
  defaultLabels: [],
  rfcStorage: "local",
};

const makeTracker = (
  ping: () => Promise<void> = vi.fn().mockResolvedValue(undefined),
): Pick<TaskTracker, "ping"> => ({ ping });

const noToolChecks: ToolCheck[] = [];
const makeProbe = (checks: ToolCheck[] = noToolChecks): ToolProbe => ({
  probe: vi.fn().mockResolvedValue(checks),
});

const run = (
  getConfig: () => Config,
  tracker: Pick<TaskTracker, "ping">,
  probe: ToolProbe = makeProbe(),
) =>
  createCheckCommand(
    getConfig,
    () => tracker as TaskTracker,
    () => "/tmp/does-not-exist/.claude/flight-rules.local.md",
    () => probe,
  )
    .exitOverride()
    .parseAsync([], { from: "user" });

const lastJson = (output: ReturnType<typeof vi.spyOn>) =>
  JSON.parse(String(vi.mocked(output).mock.calls[0]?.[0])) as {
    tracker: string | null;
    repo: string | null;
    ok: boolean;
    checks: { name: string; ok: boolean; detail: string }[];
  };

describe("check command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("reports discovered QA instructions and tells the probe they exist", async () => {
    vi.stubEnv("GITHUB_TOKEN", "tok");
    const repo = mkdtempSync(join(tmpdir(), "fr-check-qa-"));
    mkdirSync(join(repo, ".git"));
    writeFileSync(join(repo, "QA.md"), "Log in through the SSO bypass.\n");
    const finder = new QaInstructionsFinder();
    const discover = vi
      .spyOn(finder, "discover")
      .mockImplementation((input) =>
        QaInstructionsFinder.prototype.discover.call(finder, {
          ...input,
          from: repo,
        }),
      );
    const probe = makeProbe();
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    await createCheckCommand(
      () => config,
      () => makeTracker() as TaskTracker,
      () => join(repo, ".claude", "flight-rules.local.md"),
      () => probe,
      () => finder,
    )
      .exitOverride()
      .parseAsync([], { from: "user" });

    expect(discover).toHaveBeenCalled();
    const qa = lastJson(output).checks.find((c) => c.name === "qa-instructions");
    expect(qa?.ok).toBe(true);
    expect(qa?.detail).toBe(join(repo, "QA.md"));
    expect(probe.probe).toHaveBeenCalledWith({
      repo: "acme/proj",
      qaInstructionsFound: true,
    });
    output.mockRestore();
  });

  it("passes when no QA instructions exist, reporting them as optional", async () => {
    vi.stubEnv("GITHUB_TOKEN", "tok");
    const finder = new QaInstructionsFinder();
    vi.spyOn(finder, "discover").mockReturnValue({ found: false, sources: [] });
    const probe = makeProbe();
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    await createCheckCommand(
      () => config,
      () => makeTracker() as TaskTracker,
      () => "/tmp/does-not-exist/.claude/flight-rules.local.md",
      () => probe,
      () => finder,
    )
      .exitOverride()
      .parseAsync([], { from: "user" });

    const parsed = lastJson(output);
    expect(parsed.ok).toBe(true);
    expect(parsed.checks.find((c) => c.name === "qa-instructions")?.ok).toBe(false);
    expect(probe.probe).toHaveBeenCalledWith({
      repo: "acme/proj",
      qaInstructionsFound: false,
    });
    output.mockRestore();
  });

  it("reports all-ok when config, credentials, and reachability pass", async () => {
    vi.stubEnv("GITHUB_TOKEN", "tok");
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    await run(() => config, makeTracker());
    const parsed = lastJson(output);
    expect(parsed.ok).toBe(true);
    expect(parsed.tracker).toBe("github");
    expect(parsed.repo).toBe("acme/proj");
    expect(
      parsed.checks
        .filter((c) => c.name !== "qa-instructions")
        .every((c) => c.ok),
    ).toBe(true);
    output.mockRestore();
  });

  it("fails and throws when GITHUB_TOKEN is missing", async () => {
    vi.stubEnv("GITHUB_TOKEN", undefined);
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const ping = vi.fn().mockResolvedValue(undefined);
    await expect(run(() => config, makeTracker(ping))).rejects.toThrow(
      "check failed",
    );
    const parsed = lastJson(output);
    expect(parsed.ok).toBe(false);
    expect(parsed.checks.find((c) => c.name === "credentials")?.ok).toBe(false);
    expect(ping).not.toHaveBeenCalled(); // probe skipped when creds missing
    output.mockRestore();
  });

  it("fails and throws when the tracker is unreachable", async () => {
    vi.stubEnv("GITHUB_TOKEN", "tok");
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const tracker = makeTracker(
      vi.fn().mockRejectedValue(new Error("Not Found")),
    );
    await expect(run(() => config, tracker)).rejects.toThrow("check failed");
    const parsed = lastJson(output);
    expect(parsed.ok).toBe(false);
    expect(parsed.checks.find((c) => c.name === "reachable")?.detail).toContain(
      "Not Found",
    );
    output.mockRestore();
  });

  it("appends the tool probe entries to the checks", async () => {
    vi.stubEnv("GITHUB_TOKEN", "tok");
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const probe = makeProbe([
      { name: "tools:gh", ok: true, detail: "gh 2.99.0", required: true },
    ]);
    await run(() => config, makeTracker(), probe);
    const parsed = lastJson(output);
    expect(parsed.checks.find((c) => c.name === "tools:gh")).toEqual({
      name: "tools:gh",
      ok: true,
      detail: "gh 2.99.0",
      required: true,
    });
    output.mockRestore();
  });

  it("does not fail check when a non-required tool probe reports not ok", async () => {
    vi.stubEnv("GITHUB_TOKEN", "tok");
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const probe = makeProbe([
      { name: "tools:ffmpeg", ok: false, detail: "not installed", required: false },
    ]);
    await run(() => config, makeTracker(), probe);
    const parsed = lastJson(output);
    expect(parsed.ok).toBe(true);
    output.mockRestore();
  });

  it("treats the QA tools as required when only an overridden recipe exists", async () => {
    vi.stubEnv("GITHUB_TOKEN", "tok");
    // A recipe outside the config dir, referenced via qaRecipe; no default
    // flight-rules.qa.md beside the config exists.
    const dir = mkdtempSync(join(tmpdir(), "fr-check-"));
    const recipePath = join(dir, "custom-recipe.md");
    writeFileSync(recipePath, "capture evidence from op://vault/item\n");
    const configPath = join(dir, ".claude", "flight-rules.local.md");
    const overridden: Config = { ...config, qaRecipe: recipePath };

    // Real probe so the recipe is actually read; stub the spawns so no binary
    // is required and every tool reports missing.
    const enoent = Object.assign(new Error("not found"), { code: "ENOENT" });
    const probe = new NodeToolProbe({
      execFileFn: () => Promise.reject(enoent),
    });

    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    await expect(
      createCheckCommand(
        () => overridden,
        () => makeTracker() as TaskTracker,
        () => configPath,
        () => probe,
      )
        .exitOverride()
        .parseAsync([], { from: "user" }),
    ).rejects.toThrow("check failed");

    const parsed = lastJson(output);
    const playwright = parsed.checks.find(
      (c) => c.name === "tools:playwright-cli",
    ) as (ToolCheck & { required: boolean }) | undefined;
    expect(playwright?.required).toBe(true);
    expect(parsed.checks.map((c) => c.name)).not.toContain("tools:op");
    output.mockRestore();
  });

  it("fails check when a required tool probe reports not ok", async () => {
    vi.stubEnv("GITHUB_TOKEN", "tok");
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const probe = makeProbe([
      { name: "tools:gh", ok: false, detail: "gh 2.98.0 is older than required", required: true },
    ]);
    await expect(run(() => config, makeTracker(), probe)).rejects.toThrow(
      "check failed",
    );
    const parsed = lastJson(output);
    expect(parsed.ok).toBe(false);
    output.mockRestore();
  });
});

const jiraConfig: Config = {
  tracker: "jira",
  jiraHost: "acme.atlassian.net",
  jiraEmail: "me@acme.com",
  jiraProject: "PROJ",
  defaultLabels: [],
  rfcStorage: "local",
};

describe("check command (jira)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("JIRA_OAUTH_TOKEN_FILE", undefined);
    vi.stubEnv("JIRA_OAUTH_TOKEN", undefined);
    vi.stubEnv("JIRA_CLOUD_ID", undefined);
  });

  it("reports all-ok when JIRA_TOKEN is present and the probe succeeds", async () => {
    vi.stubEnv("JIRA_TOKEN", "tok");
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    await run(() => jiraConfig, makeTracker());
    const parsed = lastJson(output);
    expect(parsed.ok).toBe(true);
    expect(parsed.tracker).toBe("jira");
    output.mockRestore();
  });

  it("fails and skips the probe when JIRA_TOKEN and its aliases are missing", async () => {
    vi.stubEnv("JIRA_TOKEN", undefined);
    vi.stubEnv("JIRA_API_TOKEN", undefined);
    vi.stubEnv("JIRA_API_KEY", undefined);
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const ping = vi.fn().mockResolvedValue(undefined);
    await expect(run(() => jiraConfig, makeTracker(ping))).rejects.toThrow(
      "check failed",
    );
    const parsed = lastJson(output);
    expect(parsed.ok).toBe(false);
    expect(parsed.checks.find((c) => c.name === "credentials")?.ok).toBe(false);
    expect(
      parsed.checks.find((c) => c.name === "credentials")?.detail,
    ).toContain("JIRA_TOKEN");
    expect(ping).not.toHaveBeenCalled();
    output.mockRestore();
  });

  it("passes config and fails credentials when neither JIRA_EMAIL nor jiraEmail is set", async () => {
    vi.stubEnv("JIRA_TOKEN", "tok");
    vi.stubEnv("JIRA_EMAIL", undefined);
    const withoutEmail: Config = { ...jiraConfig };
    delete withoutEmail.jiraEmail;
    const output = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    await expect(run(() => ConfigSchema.parse(withoutEmail), makeTracker())).rejects.toThrow(
      "check failed",
    );
    const { checks } = lastJson(output);
    expect(checks.find((c) => c.name === "config")?.ok).toBe(true);
    const credentials = checks.find((c) => c.name === "credentials");
    expect(credentials?.ok).toBe(false);
    expect(credentials?.detail).toContain("JIRA_EMAIL");
    expect(credentials?.detail).not.toContain("JIRA_TOKEN (or");
    output.mockRestore();
  });
});

describe("check ticket shape mappings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("GITHUB_TOKEN", "tok");
  });

  const writeHome = (config: string): string => {
    const root = mkdtempSync(join(tmpdir(), "check-shapes-"));
    writeFileSync(join(root, "config.json"), config);
    return root;
  };

  const runWithHome = async (root: string): Promise<{ checks: Array<Record<string, unknown>>; ok: boolean }> => {
    const writes: string[] = [];
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      writes.push(String(chunk));
      return true;
    });
    try {
      await createCheckCommand(
        () => config,
        () => makeTracker() as TaskTracker,
        () => "/tmp/does-not-exist/.claude/flight-rules.local.md",
        () => makeProbe(),
        undefined,
        undefined,
        () => new FileTicketShapeStore({ home: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: root } }) }),
      )
        .exitOverride()
        .parseAsync([], { from: "user" });
    } finally {
      spy.mockRestore();
    }
    return JSON.parse(writes.join(""));
  };

  it("reports a broken mapping file without failing the check or hiding the other checks", async () => {
    const root = writeHome("{ nope");

    const report = await runWithHome(root);

    const shape = report.checks.filter((check) => check["name"] === "ticket-shape");
    expect(shape).toHaveLength(1);
    expect(shape[0]).toMatchObject({ ok: false, required: false });
    expect(String(shape[0]?.["detail"])).toContain(join(root, "config.json"));
    expect(report.checks.some((check) => check["name"] === "config")).toBe(true);
    expect(report.ok).toBe(true);
  });

  it("adds nothing when the mapping files are valid", async () => {
    const report = await runWithHome(
      writeHome(JSON.stringify({ jira: [{ site: "example.atlassian.net", project: "ABC", sections: { symptom: "customfield_10001" } }] })),
    );

    expect(report.checks.some((check) => check["name"] === "ticket-shape")).toBe(false);
  });

  it("adds nothing when there is no config.json and no config.d", async () => {
    const report = await runWithHome(mkdtempSync(join(tmpdir(), "check-shapes-empty-")));

    expect(report.checks.some((check) => check["name"] === "ticket-shape")).toBe(false);
    expect(report.ok).toBe(true);
  });
});

describe("check GitHub sign-in", () => {
  type Report = { ok: boolean; checks: { name: string; ok: boolean; detail: string }[] };
  const ghAuthOk: ToolCheck = { name: "tools:gh-auth", ok: true, detail: "authenticated", required: true };

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const capture = async (command: () => Promise<unknown>): Promise<{ report: Report; printed: string }> => {
    const writes: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      writes.push(String(chunk));
      return true;
    });
    await command().catch((error: unknown) => {
      if (!(error instanceof Error) || error.name !== "ReadinessFailedError") throw error;
    });
    const printed = writes.join("");
    return { report: JSON.parse(printed) as Report, printed };
  };

  const checkWith = (
    execFileFn: () => Promise<{ stdout: string; stderr: string }>,
    probe: ToolProbe,
    tracker: Pick<TaskTracker, "ping"> = { ping: vi.fn().mockResolvedValue({ tokenScopes: ["repo", "project"] }) },
    env: Record<string, string> = {},
  ) => {
    const githubLogin = new GhCliGitHubLogin({ env, execFileFn });
    return capture(() =>
      createCheckCommand(
        () => config,
        () => tracker as TaskTracker,
        () => "/tmp/does-not-exist/.claude/flight-rules.local.md",
        () => probe,
        undefined,
        () => new NodeRepositoryReadiness({ env, githubLogin }),
      )
        .exitOverride()
        .parseAsync([], { from: "user" }),
    );
  };

  const printing = (token: string) => () => Promise.resolve({ stdout: `${token}\n`, stderr: "" });
  const named = (report: Report, name: string) => report.checks.find((check) => check.name === name);

  it("passes credentials with only a gh login and names it for both", async () => {
    const { report } = await checkWith(printing("gho_fake"), makeProbe([ghAuthOk]));

    expect(report.ok).toBe(true);
    expect(named(report, "credentials")).toMatchObject({ ok: true, detail: "present" });
    expect(named(report, "github:sign-in")?.detail).toBe("tracker: gh login; pull requests: gh login");
  });

  it("fails credentials when signed out, naming both ways to sign in", async () => {
    const ping = vi.fn().mockResolvedValue(undefined);
    const signedOut = () => Promise.reject(Object.assign(new Error("failed"), { code: 1, stderr: "not logged in" }));

    const { report } = await checkWith(signedOut, makeProbe(), { ping });

    expect(named(report, "credentials")?.ok).toBe(false);
    expect(named(report, "credentials")?.detail).toContain("gh auth login");
    expect(named(report, "credentials")?.detail).toContain("GITHUB_TOKEN");
    expect(named(report, "github:sign-in")?.detail).toBe("tracker: none; pull requests: none");
    expect(ping).not.toHaveBeenCalled();
  });

  it("does not advise gh auth login when GH_TOKEN keeps the gh login unused", async () => {
    const execFileFn = vi.fn();

    const { report } = await checkWith(execFileFn, makeProbe(), undefined, { GH_TOKEN: "made-up" });

    const credentials = named(report, "credentials");
    expect(credentials?.ok).toBe(false);
    expect(credentials?.detail).toContain("Set GITHUB_TOKEN, or unset GH_TOKEN.");
    expect(credentials?.detail).not.toContain("gh auth login");
    expect(execFileFn).not.toHaveBeenCalled();
  });

  it("names the command that adds a missing project scope without failing", async () => {
    const tracker = { ping: vi.fn().mockResolvedValue({ tokenScopes: ["repo"] }) };

    const { report } = await checkWith(printing("gho_fake"), makeProbe([ghAuthOk]), tracker);

    expect(report.ok).toBe(true);
    expect(named(report, "github:sign-in")?.detail).toContain(
      "gh auth refresh --hostname github.com --scopes project",
    );
  });

  it("hides a token of unknown format that a failing probe prints", async () => {
    const token = "unfamiliar-format-9f8e7d";
    const probe = new NodeToolProbe({
      env: {},
      execFileFn: () => Promise.reject(Object.assign(new Error("failed"), { stderr: `refused ${token}` })),
    });

    const { report, printed } = await checkWith(printing(token), probe);

    expect(named(report, "tools:gh-auth")?.detail).toBe("refused [REDACTED]");
    expect(printed).not.toContain(token);
  });

  it("reports your own sign-in under --as me when an App is configured", async () => {
    const directory = mkdtempSync(join(tmpdir(), "fr-check-as-me-"));
    const env = {
      HOME: directory,
      PATH: installFakeGh(directory).path,
      FLIGHT_RULES_GITHUB_APP_TOKEN: "app-token",
      FLIGHT_RULES_GITHUB_APP_SLUG: "acme",
    };
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in this test")));
    const core = createFlightRules({ cwd: directory, env, ghLogin: true });
    vi.spyOn(core, "probe").mockReturnValue(makeProbe([ghAuthOk]));
    const program = buildProgram(
      () => makeTracker() as TaskTracker,
      () => config,
      () => core.prHost(),
      () => join(directory, "flight-rules.local.md"),
      core,
    );

    const { report } = await capture(() => program.parseAsync(["--as", "me", "check"], { from: "user" }));

    expect(named(report, "github:sign-in")?.detail).toContain("tracker: gh login; pull requests: gh login");
    expect(report.checks.filter((check) => check.name.startsWith("identity:"))).toEqual([]);
  });
});
