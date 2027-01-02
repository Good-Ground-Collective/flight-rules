import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { chmodSync, writeFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { layeredBody } from "../../tasks/body-validation/__tests__/valid-bodies.js";
import type { ActingIdentity } from "../../github-app/acting-identity.schema.js";
import type { FlightRules } from "../../flight-rules/flight-rules.js";

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn().mockImplementation(function () {
    return {
      rest: {
        issues: {
          create: vi.fn().mockResolvedValue({
            data: {
              number: 1,
              state: "open",
              labels: [],
              title: "T",
              body: "B",
              updated_at: "2026-01-01T00:00:00Z",
              assignee: null,
            },
          }),
        },
        repos: {
          get: vi.fn().mockResolvedValue({ data: { full_name: "acme/proj" } }),
        },
      },
    };
  }),
}));

vi.mock("@octokit/graphql", () => ({
  graphql: Object.assign(vi.fn(), { defaults: vi.fn().mockReturnValue(vi.fn()) }),
}));

vi.mock("../../tasks/jira-task-tracker/jira-client.js", () => ({
  JiraClient: class {
    request = vi.fn().mockResolvedValue({ accountId: "acct-1" });
  },
}));

const writeConfig = (dir: string, content: string): string => {
  const claudeDir = join(dir, ".claude");
  mkdirSync(claudeDir, { recursive: true });
  const filePath = join(claudeDir, "flight-rules.local.md");
  writeFileSync(filePath, content);
  return filePath;
};

/** A real `gh` is slow to start on a cold CI runner and `gh auth status` depends on the host's login. */
const stubGh = (dir: string): void => {
  const binDir = join(dir, "bin");
  mkdirSync(binDir, { recursive: true });
  const fakeGh = join(binDir, "gh");
  writeFileSync(
    fakeGh,
    '#!/bin/sh\ncase "$1" in\n  --version) echo "gh version 2.99.0" ;;\n  auth) echo "Logged in to github.com" ;;\n  api) echo true ;;\nesac\n',
  );
  chmodSync(fakeGh, 0o755);
  vi.stubEnv("PATH", `${binDir}:${process.env["PATH"] ?? ""}`);
};

describe("run", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    // Keep the developer's own ~/.claude/settings.json out of the merge.
    vi.stubEnv("CLAUDE_CONFIG_DIR", join(tmpdir(), `fr-cli-no-user-settings-${Date.now()}`));
  });

  it("reads config from user settings when no config file exists", async () => {
    const dir = join(tmpdir(), `fr-cli-settings-${Date.now()}`);
    const userDir = join(dir, "user");
    mkdirSync(userDir, { recursive: true });
    writeFileSync(
      join(userDir, "settings.json"),
      JSON.stringify({
        pluginConfigs: {
          "flight-rules@flight-rules": { options: { tracker: "github", repo: "acme/proj" } },
        },
      }),
    );
    vi.stubEnv("CLAUDE_CONFIG_DIR", userDir);
    vi.stubEnv("FLIGHT_RULES_HOST", "claude");
    vi.stubEnv("FLIGHT_RULES_CONFIG", undefined);
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(dir);

    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { run } = await import("../cli.js");
    await run(["config", "show"]);

    expect(output).toHaveBeenCalledWith(expect.stringContaining('"repo":"acme/proj"') as string);
    output.mockRestore();
    cwd.mockRestore();
  });

  it('routes "epic create" through the tracker and prints JSON', async () => {
    const dir = join(tmpdir(), `fr-cli-test-${Date.now()}`);
    const configPath = writeConfig(dir, `---\ntracker: github\nrepo: acme/proj\n---\n`);
    vi.stubEnv("GITHUB_TOKEN", "test-token");
    vi.stubEnv("FLIGHT_RULES_CONFIG", configPath);

    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { run } = await import("../cli.js");
    await run(["epic", "create", "--title", "T", "--body", layeredBody("B")]);

    expect(output).toHaveBeenCalledWith(expect.stringContaining('"id":"1"') as string);
    output.mockRestore();
  });

  it("prints a nonexistent config path without reading config or requiring credentials", async () => {
    vi.stubEnv("FLIGHT_RULES_CONFIG", "/tmp/fr-none/does-not-exist.md");
    const savedToken = process.env["GITHUB_TOKEN"];
    delete process.env["GITHUB_TOKEN"];
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const { run } = await import("../cli.js");
      await run(["config", "path"]);
      expect(output).toHaveBeenCalledExactlyOnceWith("/tmp/fr-none/does-not-exist.md\n");
    } finally {
      output.mockRestore();
      if (savedToken !== undefined) process.env["GITHUB_TOKEN"] = savedToken;
    }
  });

  it("does not require GITHUB_TOKEN to show help", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { run } = await import("../cli.js");
    // program-level exitOverride makes --help reject rather than process.exit
    await expect(run(["--help"])).rejects.toThrow();
  });

  it("builds a JiraTaskTracker for a jira config so check passes", async () => {
    const dir = join(tmpdir(), `fr-cli-jira-${Date.now()}`);
    stubGh(dir);
    const configPath = writeConfig(
      dir,
      `---\ntracker: jira\njiraHost: acme.atlassian.net\njiraEmail: me@acme.com\njiraProject: PROJ\n---\n`,
    );
    vi.stubEnv("JIRA_TOKEN", "jira-token");
    vi.stubEnv("JIRA_EMAIL", "me@acme.com");
    vi.stubEnv("JIRA_OAUTH_TOKEN_FILE", undefined);
    vi.stubEnv("JIRA_OAUTH_TOKEN", undefined);
    vi.stubEnv("JIRA_CLOUD_ID", undefined);
    vi.stubEnv("JIRA_REPORTER_ACCOUNT_ID", undefined);
    vi.stubEnv("FLIGHT_RULES_CONFIG", configPath);

    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { run } = await import("../cli.js");
    await run(["check"]);

    expect(output).toHaveBeenCalledWith(expect.stringContaining('"tracker":"jira"') as string);
    expect(output).toHaveBeenCalledWith(expect.stringContaining('"ok":true') as string);
    output.mockRestore();
  });

  it("takes the jira email from config and the token from JIRA_API_TOKEN when nothing else is set", async () => {
    const dir = join(tmpdir(), `fr-cli-jira-alias-${Date.now()}`);
    stubGh(dir);
    const configPath = writeConfig(
      dir,
      `---\ntracker: jira\njiraHost: acme.atlassian.net\njiraEmail: me@acme.com\njiraProject: PROJ\n---\n`,
    );
    vi.stubEnv("JIRA_TOKEN", undefined);
    vi.stubEnv("JIRA_API_KEY", undefined);
    vi.stubEnv("JIRA_EMAIL", undefined);
    vi.stubEnv("JIRA_API_TOKEN", "jira-token");
    vi.stubEnv("JIRA_OAUTH_TOKEN_FILE", undefined);
    vi.stubEnv("JIRA_OAUTH_TOKEN", undefined);
    vi.stubEnv("JIRA_CLOUD_ID", undefined);
    vi.stubEnv("JIRA_REPORTER_ACCOUNT_ID", undefined);
    vi.stubEnv("FLIGHT_RULES_CONFIG", configPath);

    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { run } = await import("../cli.js");
    await run(["check"]);

    expect(output).toHaveBeenCalledWith(expect.stringContaining('"ok":true') as string);
    output.mockRestore();
  });

  it("honors --tracker to override the configured tracker for one run", async () => {
    const dir = join(tmpdir(), `fr-cli-override-${Date.now()}`);
    const configPath = writeConfig(
      dir,
      `---\ntracker: jira\njiraHost: acme.atlassian.net\njiraEmail: me@acme.com\njiraProject: PROJ\nrepo: acme/proj\n---\n`,
    );
    vi.stubEnv("GITHUB_TOKEN", "gh-token");
    vi.stubEnv("FLIGHT_RULES_CONFIG", configPath);

    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { run } = await import("../cli.js");
    // The configured repo doesn't exist on GitHub, so the real tool probe's
    // gh-push check legitimately fails here — this test only cares that the
    // override routed `check` to the github tracker, not that the probe passed.
    await run(["--tracker", "github", "check"]).catch(() => undefined);

    expect(output).toHaveBeenCalledWith(expect.stringContaining('"tracker":"github"') as string);
    output.mockRestore();
  });
});

describe("--repository", () => {
  it("passes the repository to the PR host while tickets keep using the configured tracker", async () => {
    const dir = join(tmpdir(), `fr-cli-repository-${Date.now()}`);
    const configPath = writeConfig(dir, `---\ntracker: github\nrepo: acme/proj\n---\n`);
    vi.stubEnv("GITHUB_TOKEN", "gh-token");
    vi.stubEnv("FLIGHT_RULES_CONFIG", configPath);
    const { createFlightRules } = await import("../../flight-rules/flight-rules.js");
    const core = createFlightRules();
    const prHost = vi.spyOn(core, "prHost");
    const tracker = vi.spyOn(core, "tracker");
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { run } = await import("../cli.js");

    await run(["--repository", "other/repo", "pr", "threads", "1"], core).catch(() => undefined);

    expect(prHost).toHaveBeenCalledWith(undefined, "other/repo");
    expect(core.config().repo).toBe("acme/proj");
    expect(tracker).not.toHaveBeenCalledWith(undefined, "other/repo");
    output.mockRestore();
  });

  it("rejects an invalid value before any gh call", async () => {
    const dir = join(tmpdir(), `fr-cli-repository-bad-${Date.now()}`);
    const configPath = writeConfig(dir, `---\ntracker: github\nrepo: acme/proj\n---\n`);
    vi.stubEnv("FLIGHT_RULES_CONFIG", configPath);
    const { run } = await import("../cli.js");

    await expect(run(["--repository", "nonsense", "pr", "threads", "1"])).rejects.toThrow('expected "owner/repo"');
  });
});

describe("--as", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const setup = async () => {
    const dir = join(tmpdir(), `fr-cli-as-${Date.now()}-${Math.random()}`);
    const configPath = writeConfig(dir, `---\ntracker: github\nrepo: acme/proj\n---\n`);
    vi.stubEnv("GITHUB_TOKEN", "gh-token");
    vi.stubEnv("FLIGHT_RULES_CONFIG", configPath);
    const { createFlightRules } = await import("../../flight-rules/flight-rules.js");
    const core = createFlightRules();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { run } = await import("../cli.js");
    return { core, output, run };
  };

  it("passes me to the PR host", async () => {
    const { core, run } = await setup();
    const prHost = vi.spyOn(core, "prHost");

    await run(["--as", "me", "pr", "threads", "1"], core).catch(() => undefined);

    expect(prHost).toHaveBeenCalledWith(undefined, undefined, "me");
  });

  it("rejects any value but me and names me", async () => {
    const { core, run } = await setup();
    const error = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    await expect(run(["--as", "bot", "whoami"], core)).rejects.toMatchObject({ code: "commander.invalidArgument" });

    expect(error.mock.calls.join("")).toContain("Allowed choices are me");
  });

  it("hands --as me to the resolver that decides who commit attribution acts as", async () => {
    for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) vi.stubEnv(name, undefined);
    const launchHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: process.cwd(), encoding: "utf8" }).trim();
    const repo = realpathSync(mkdtempSync(join(tmpdir(), "fr-cli-as-commit-")));
    try {
      const git = (...args: string[]): string => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
      git("init", "-q", "-b", "main");
      git("config", "user.name", "Owner Name");
      git("config", "user.email", "owner-config@example.com");
      git("config", "commit.gpgsign", "false");
      const { core, run } = await setup();
      const botApp: ActingIdentity = {
        kind: "app",
        app: {
          login: "fake-bot[bot]",
          installationToken: async () => "unused",
          evict: () => undefined,
          botUserId: async () => 7,
          commitIdentity: async () => ({ name: "Fake Bot[bot]", email: "7+fake-bot[bot]@users.noreply.github.com" }),
          coAuthor: () => undefined,
        },
      };
      const identity = vi
        .spyOn(core, "identity")
        .mockImplementation((actAs) => (actAs === "me" ? { kind: "owner" } : botApp));

      await run(["--as", "me", "git", "raw", "--reason", "r", "--", "-C", repo, "commit", "-q", "--allow-empty", "-m", "x"], core);

      expect(identity).toHaveBeenCalledWith("me");
      expect(git("log", "-1", "--format=%an")).toBe("Owner Name");
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
    expect(execFileSync("git", ["rev-parse", "HEAD"], { cwd: process.cwd(), encoding: "utf8" }).trim()).toBe(launchHead);
  });

  it("makes whoami report the owner under --as me", async () => {
    const bin = join(tmpdir(), `fr-cli-as-gh-${Date.now()}-${Math.random()}`);
    mkdirSync(bin, { recursive: true });
    const gh = join(bin, "gh");
    writeFileSync(gh, `#!/bin/sh\nprintf '%s' '{"login":"octo","id":7}'\n`, { mode: 0o755 });
    vi.stubEnv("PATH", `${bin}:${process.env["PATH"] ?? ""}`);
    vi.stubEnv("CLAUDE_CONFIG_DIR", join(bin, "no-user-settings"));
    vi.stubEnv("FLIGHT_RULES_GITHUB_APP_TOKEN", "ghs_envtoken");
    vi.stubEnv("FLIGHT_RULES_GITHUB_APP_SLUG", "acme-bot");
    const { core, output, run } = await setup();

    await run(["--as", "me", "whoami"], core);

    expect(output).toHaveBeenCalledWith(`${JSON.stringify({ login: "octo", kind: "user", id: 7 })}\n`);
  });
});

describe("root options and ticket --repository", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const setup = async () => {
    const dir = join(tmpdir(), `fr-cli-positional-${Date.now()}-${Math.random()}`);
    const configPath = writeConfig(dir, `---\ntracker: github\nrepo: acme/proj\n---\n`);
    vi.stubEnv("GITHUB_TOKEN", "gh-token");
    vi.stubEnv("FLIGHT_RULES_CONFIG", configPath);
    const { createFlightRules } = await import("../../flight-rules/flight-rules.js");
    const core = createFlightRules();
    const ticket = { id: "7", title: "T", body: "B", labels: [], state: "open", attachments: [] };
    const stub = {
      getTicketFormatSignals: vi.fn().mockResolvedValue({ issueType: "Task", metadata: {} }),
      createTicket: vi.fn().mockResolvedValue(ticket),
      getTicket: vi.fn().mockResolvedValue(ticket),
      updateTicketDescription: vi.fn().mockResolvedValue(ticket),
      updateTicketMetadata: vi.fn().mockResolvedValue(undefined),
      updateInitiativeMetadata: vi.fn().mockResolvedValue(undefined),
      getInitiative: vi.fn().mockResolvedValue({ id: "7", size: "initiative", title: "T", body: "B", epics: [], metadata: {} }),
    };
    const tracker = vi.spyOn(core, "tracker").mockReturnValue(stub as never);
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const { run } = await import("../cli.js");
    return { core, stub, tracker, run };
  };

  it("passes ticket create --repository to the tracker", async () => {
    const { core, stub, run } = await setup();

    await run(
      ["ticket", "create", "--title", "T", "--body", layeredBody("note"), "--repository", "owner/repo"],
      core,
    );

    expect(stub.createTicket).toHaveBeenCalledWith(
      expect.objectContaining({ repository: "owner/repo" }),
    );
  });

  it("passes ticket edit --repository to the tracker", async () => {
    const { core, stub, run } = await setup();

    await run(["ticket", "edit", "7", "--body", layeredBody("note"), "--repository", "owner/repo"], core);

    expect(stub.updateTicketMetadata).toHaveBeenCalledWith("7", { repository: "owner/repo" });
  });

  it("passes ticket edit --sandbox to the tracker", async () => {
    const { core, stub, run } = await setup();

    await run(["ticket", "edit", "7", "--sandbox", "host"], core);

    expect(stub.updateTicketMetadata).toHaveBeenCalledWith("7", { sandbox: "host" });
  });

  it("passes initiative edit --sandbox to the tracker", async () => {
    const { core, stub, run } = await setup();

    await run(["initiative", "edit", "7", "--sandbox", "host"], core);

    expect(stub.updateInitiativeMetadata).toHaveBeenCalledWith("7", { sandbox: "host" });
  });

  it("still reads a root --repository before the subcommand as the PR host override", async () => {
    const { core, run } = await setup();
    const prHost = vi.spyOn(core, "prHost");

    await run(["--repository", "a/b", "pr", "threads", "1"], core).catch(() => undefined);

    expect(prHost).toHaveBeenCalledWith(undefined, "a/b");
  });

  it("still reads a root --tracker before the subcommand", async () => {
    const { core, tracker, run } = await setup();

    await run(["--tracker", "jira", "ticket", "get", "7"], core).catch(() => undefined);

    expect(tracker).toHaveBeenCalledWith("jira");
  });
});

describe("injected core", () => {
  it("does not call any accessor when showing help", async () => {
    const core: FlightRules = {
      configPath: vi.fn(),
      config: vi.fn(),
      tracker: vi.fn(),
      trackerIdentity: vi.fn(),
      prHost: vi.fn(),
      git: vi.fn(),
      gitConfigOperations: vi.fn(),
      probe: vi.fn(),
      readiness: vi.fn(),
      docs: vi.fn(),
      ticketShapes: vi.fn(),
      mappingFieldCheck: vi.fn(),
      pluginVersionCheck: vi.fn(),
      localOperations: vi.fn(),
      reviewOperations: vi.fn(),
      trackerEntityOperations: vi.fn(),
      configStore: vi.fn(),
      installation: vi.fn(),
      host: vi.fn(),
      mainCheckout: vi.fn(),
      evidence: vi.fn(),
      cloneLocator: vi.fn(),
      identity: vi.fn(),
      mergeCoAuthor: vi.fn(),
    };
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const { run } = await import("../cli.js");
      await expect(run(["--help"], core)).rejects.toMatchObject({
        code: "commander.helpDisplayed",
      });
      for (const [name, accessor] of Object.entries(core)) {
        if (name === "gitConfigOperations") expect(accessor).toHaveBeenCalledOnce();
        else expect(accessor).not.toHaveBeenCalled();
      }
    } finally {
      output.mockRestore();
    }
  });
});
