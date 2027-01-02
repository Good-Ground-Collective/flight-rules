import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Octokit } from "@octokit/rest";
import { createFlightRules, DefaultFlightRules } from "../flight-rules.js";
import { GitHubTaskTracker } from "../../tasks/github-task-tracker/github-task-tracker.js";
import { JiraTaskTracker } from "../../tasks/jira-task-tracker/jira-task-tracker.js";
import { GhPullRequestHost } from "../../pr/pull-request-host/gh-pull-request-host.js";
import { NodeGitExecutor } from "../../git/git-executor/git-executor.js";
import { NodeToolProbe } from "../../tasks/tool-probe/tool-probe.js";

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn().mockImplementation(function () {
    return { hook: { wrap: vi.fn() } };
  }),
}));
vi.mock("@octokit/graphql", () => ({
  graphql: Object.assign(vi.fn(), { defaults: vi.fn().mockReturnValue(vi.fn()) }),
}));
vi.mock("../../tasks/jira-task-tracker/jira-client.js", () => ({
  JiraClient: class {
    request = vi.fn();
  },
}));

let cwd: string;
const configText = (tracker: string, repo = "acme/proj"): string =>
  `---\ntracker: ${tracker}\nrepo: ${repo}\njiraHost: acme.atlassian.net\njiraEmail: me@acme.com\njiraProject: PROJ\n---\n`;
const writeConfig = (tracker = "github", repo = "acme/proj"): string => {
  const directory = join(cwd, ".claude");
  mkdirSync(directory, { recursive: true });
  const path = join(directory, "flight-rules.local.md");
  writeFileSync(path, configText(tracker, repo));
  return path;
};

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "fr-core-"));
  // Keep the developer's own ~/.claude/settings.json out of every merge.
  vi.stubEnv("HOME", join(cwd, "home"));
});
afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe("identity", () => {
  const appEnv = {
    CLAUDE_CONFIG_DIR: "no-user-settings",
    FLIGHT_RULES_GITHUB_APP_TOKEN: "ghs_envtoken",
    FLIGHT_RULES_GITHUB_APP_SLUG: "acme-bot",
  };

  it("is the owner when no identity is configured", () => {
    writeConfig();
    expect(createFlightRules({ cwd, env: { CLAUDE_CONFIG_DIR: "none" } }).identity()).toEqual({ kind: "owner" });
  });

  it("is the app, with login from the slug, when an env token is configured", () => {
    writeConfig();
    const identity = createFlightRules({ cwd, env: appEnv }).identity();
    expect(identity).toMatchObject({ kind: "app", app: { login: "acme-bot[bot]" } });
  });

  it("is the app for a key identity without reading the key file or the network", () => {
    const directory = join(cwd, ".claude");
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, "flight-rules.local.md"),
      `---\ntracker: github\nrepo: acme/proj\ngithubAppId: 5\ngithubAppSlug: acme-bot\ngithubAppPrivateKeyPath: ${join(cwd, "missing.pem")}\n---\n`,
    );
    expect(createFlightRules({ cwd, env: { CLAUDE_CONFIG_DIR: "none" } }).identity()).toMatchObject({ kind: "app" });
  });

  it("is the owner with no config file at all", () => {
    expect(createFlightRules({ cwd, env: { CLAUDE_CONFIG_DIR: join(cwd, "nowhere") } }).identity()).toEqual({ kind: "owner" });
  });

  it("is the app for an env-token-only setup with no config file", () => {
    const identity = createFlightRules({ cwd, env: { ...appEnv, CLAUDE_CONFIG_DIR: join(cwd, "nowhere") } }).identity();
    expect(identity).toMatchObject({ kind: "app", app: { login: "acme-bot[bot]" } });
  });

  it("is the owner under --as me even with a token configured", () => {
    writeConfig();
    expect(createFlightRules({ cwd, env: appEnv }).identity("me")).toEqual({ kind: "owner" });
    expect(createFlightRules({ cwd, env: appEnv, actAs: "me" }).identity()).toEqual({ kind: "owner" });
  });
});

describe("mergeCoAuthor", () => {
  const appEnv = { CLAUDE_CONFIG_DIR: "no-user-settings", FLIGHT_RULES_GITHUB_APP_TOKEN: "ghs_envtoken", FLIGHT_RULES_GITHUB_APP_SLUG: "acme-bot" };

  it("is the configured co-author for an app identity, and none under --as me", () => {
    const directory = join(cwd, ".claude");
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, "flight-rules.local.md"),
      "---\ntracker: github\nrepo: acme/proj\ncoAuthorName: Jo Owner\ncoAuthorEmail: jo@example.com\n---\n",
    );
    const core = createFlightRules({ cwd, env: appEnv });
    expect(core.mergeCoAuthor()).toEqual({ name: "Jo Owner", email: "jo@example.com" });
    expect(core.mergeCoAuthor("me")).toBeUndefined();
  });

  it("is none for an app without a co-author and for the owner", () => {
    writeConfig();
    expect(createFlightRules({ cwd, env: appEnv }).mergeCoAuthor()).toBeUndefined();
    expect(createFlightRules({ cwd, env: { CLAUDE_CONFIG_DIR: "none" } }).mergeCoAuthor()).toBeUndefined();
  });
});

describe("host resolution", () => {
  const withInstallation = (props: ConstructorParameters<typeof DefaultFlightRules>[0], host: "claude" | "codex" | undefined): DefaultFlightRules => {
    const core = new DefaultFlightRules({ cwd, ...props });
    vi.spyOn(core, "installation").mockReturnValue({ host: () => host } as ReturnType<DefaultFlightRules["installation"]>);
    return core;
  };

  it("prefers the explicit host prop over FLIGHT_RULES_HOST, the session host and the installation", () => {
    const core = withInstallation({ host: "codex", env: { FLIGHT_RULES_HOST: "claude" } }, "claude");
    expect(core.host({ sessionHost: "claude" })).toBe("codex");
  });

  it("prefers FLIGHT_RULES_HOST over the session host and the installation", () => {
    const core = withInstallation({ env: { FLIGHT_RULES_HOST: "codex" } }, "claude");
    expect(core.host({ sessionHost: "claude" })).toBe("codex");
  });

  it("prefers the session host over the installation, then the installation, then claude", () => {
    expect(withInstallation({ env: {} }, "claude").host({ sessionHost: "codex" })).toBe("codex");
    expect(withInstallation({ env: {} }, "codex").host()).toBe("codex");
    expect(withInstallation({ env: {} }, undefined).host()).toBe("claude");
  });
});

describe("createFlightRules", () => {
  it("constructs without accessing config or credentials", () => {
    // An empty user settings dir keeps the developer's own settings out of the merge.
    const core = createFlightRules({
      cwd: join(cwd, "missing"),
      env: { CLAUDE_CONFIG_DIR: join(cwd, "no-user-settings") },
    });
    expect(core).toBeInstanceOf(DefaultFlightRules);
    expect(() => core.config()).toThrow("No flight-rules config found");
    expect(() => core.tracker()).toThrow("No flight-rules config found");
    expect(() => core.prHost()).toThrow("No flight-rules config found");
  });

  it("binds PR subprocesses to the environment captured when the core launches", async () => {
    writeConfig();
    const fixtureBin = join(cwd, "fixture-bin");
    mkdirSync(fixtureBin);
    const fakeGh = join(fixtureBin, "gh");
    writeFileSync(fakeGh, '#!/bin/sh\nprintf "%s" "$FR_FIXTURE"\n');
    chmodSync(fakeGh, 0o755);
    const env: Record<string, string | undefined> = {
      PATH: `${fixtureBin}:${process.env.PATH ?? ""}`,
      CLAUDE_CONFIG_DIR: join(cwd, "no-user-settings"),
      FR_FIXTURE: "launch",
    };
    const core = createFlightRules({ cwd, env });
    env.FR_FIXTURE = "mutated-after-launch";

    await expect(core.prHost().defaultBranch()).resolves.toBe("launch");
  });

  it("targets the overridden repository on every gh call and leaves the tracker on config repo", async () => {
    writeConfig();
    const fixtureBin = join(cwd, "fixture-bin");
    mkdirSync(fixtureBin);
    const log = join(cwd, "gh-args.log");
    const fakeGh = join(fixtureBin, "gh");
    writeFileSync(fakeGh, `#!/bin/sh\nprintf "%s\\n" "$*" >> "${log}"\nprintf main\n`);
    chmodSync(fakeGh, 0o755);
    const core = createFlightRules({
      cwd,
      env: {
        PATH: `${fixtureBin}:${process.env.PATH ?? ""}`,
        CLAUDE_CONFIG_DIR: join(cwd, "no-user-settings"),
        GITHUB_TOKEN: "t",
      },
    });

    await core.prHost(undefined, "other/repo").defaultBranch();

    const calls = readFileSync(log, "utf8").trim().split("\n");
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toContain("other/repo");
    expect(calls.join("\n")).not.toContain("acme/proj");
    expect(core.config().repo).toBe("acme/proj");
    expect(core.tracker()).toBeInstanceOf(GitHubTaskTracker);
  });

  describe("acting identity", () => {
    const installGh = (): string => {
      const fixtureBin = join(cwd, "fixture-bin");
      mkdirSync(fixtureBin);
      const fakeGh = join(fixtureBin, "gh");
      writeFileSync(fakeGh, '#!/bin/sh\nprintf "%s" "${GH_TOKEN-unset}"\n');
      chmodSync(fakeGh, 0o755);
      return fixtureBin;
    };
    const envWith = (extra: Record<string, string>): Record<string, string | undefined> => ({
      PATH: `${installGh()}:${process.env.PATH ?? ""}`,
      CLAUDE_CONFIG_DIR: join(cwd, "no-user-settings"),
      ...extra,
    });
    const appCredentials = { FLIGHT_RULES_GITHUB_APP_TOKEN: "ghs_install", FLIGHT_RULES_GITHUB_APP_SLUG: "acme-bot" };

    it("gives gh the installation token as the app without touching the launch environment", async () => {
      writeConfig();
      const env = envWith({ ...appCredentials, GH_TOKEN: "owner-token" });
      const core = createFlightRules({ cwd, env });

      await expect(core.prHost().defaultBranch()).resolves.toBe("ghs_install");
      expect(env["GH_TOKEN"]).toBe("owner-token");
      expect(process.env["GH_TOKEN"]).not.toBe("ghs_install");
    });

    it("leaves the gh environment alone under --as me", async () => {
      writeConfig();
      const core = createFlightRules({ cwd, env: envWith({ ...appCredentials, GH_TOKEN: "owner-token" }) });
      await expect(core.prHost(undefined, undefined, "me").defaultBranch()).resolves.toBe("owner-token");
    });

    it("leaves the gh environment alone with no identity configured", async () => {
      writeConfig();
      const core = createFlightRules({ cwd, env: envWith({ GH_TOKEN: "owner-token" }) });
      await expect(core.prHost().defaultBranch()).resolves.toBe("owner-token");
    });

    it("builds the tracker as the app without GITHUB_TOKEN, and requires it as the owner", () => {
      writeConfig();
      const core = createFlightRules({ cwd, env: envWith(appCredentials) });
      expect(core.tracker()).toBeInstanceOf(GitHubTaskTracker);
      expect(() => core.tracker(undefined, "me")).toThrow("GITHUB_TOKEN environment variable is required");
    });
  });

  it("rejects a malformed overridden repository before any gh call", () => {
    writeConfig();
    const core = createFlightRules({ cwd, env: {} });
    expect(() => core.prHost(undefined, "not-a-repo")).toThrow('expected "owner/repo"');
  });

  it.each(["github", "jira"])("honors overrides on a %s config", (tracker) => {
    writeConfig(tracker);
    const core = createFlightRules({
      cwd,
      env: {
        GITHUB_TOKEN: "gh-token",
        JIRA_TOKEN: "jira-token",
        JIRA_EMAIL: "me@acme.com",
      },
    });
    expect(core.tracker("github")).toBeInstanceOf(GitHubTaskTracker);
    expect(core.tracker("jira")).toBeInstanceOf(JiraTaskTracker);
    expect(() => core.tracker("other")).toThrow(
      'Invalid --tracker "other" — expected "github" or "jira"',
    );
  });

  it("reports the credential required by the overridden tracker", () => {
    writeConfig();
    expect(() => createFlightRules({ cwd, env: { GITHUB_TOKEN: "t" } }).tracker("jira")).toThrow(
      "JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY) environment variable is required",
    );
    writeFileSync(
      join(cwd, ".claude", "flight-rules.local.md"),
      "---\ntracker: jira\njiraHost: acme.atlassian.net\njiraProject: PROJ\n---\n",
    );
    expect(() => createFlightRules({ cwd, env: { JIRA_TOKEN: "t" } }).tracker()).toThrow(
      "JIRA_EMAIL environment variable or jiraEmail config is required",
    );
    writeConfig("jira");
    expect(() =>
      createFlightRules({ cwd, env: { JIRA_TOKEN: "t", JIRA_EMAIL: "me@acme.com" } }).tracker(
        "github",
      ),
    ).toThrow("GITHUB_TOKEN environment variable is required");
  });

  it("observes credentials added, changed and removed from the injected environment", () => {
    writeConfig();
    const env: Record<string, string | undefined> = {};
    const core = createFlightRules({ cwd, env });
    expect(() => core.tracker()).toThrow("GITHUB_TOKEN environment variable is required");
    env["GITHUB_TOKEN"] = "first";
    const first = core.tracker();
    expect(first).toBeInstanceOf(GitHubTaskTracker);
    env["GITHUB_TOKEN"] = "second";
    expect(core.tracker()).not.toBe(first);
    delete env["GITHUB_TOKEN"];
    expect(() => core.tracker()).toThrow("GITHUB_TOKEN environment variable is required");
  });

  it("re-reads config for every config, tracker and PR host call", () => {
    const path = writeConfig();
    const core = createFlightRules({
      cwd,
      env: { GITHUB_TOKEN: "t", CLAUDE_CONFIG_DIR: join(cwd, "no-user-settings") },
    });
    expect(core.config().repo).toBe("acme/proj");
    expect(core.tracker()).toBeInstanceOf(GitHubTaskTracker);
    expect(core.prHost()).toBeInstanceOf(GhPullRequestHost);
    writeConfig("github", "acme/changed");
    expect(core.config().repo).toBe("acme/changed");
    rmSync(path);
    expect(() => core.config()).toThrow("No flight-rules config found");
    expect(() => core.tracker()).toThrow("No flight-rules config found");
    expect(() => core.prHost()).toThrow("No flight-rules config found");
  });

  it("resolves config paths with explicit props before live env before cwd discovery", () => {
    const discovered = writeConfig();
    const env = { FLIGHT_RULES_CONFIG: "env.md" };
    expect(createFlightRules({ cwd, env, configPath: "explicit.md" }).configPath()).toBe(
      join(cwd, "explicit.md"),
    );
    const core = createFlightRules({ cwd, env });
    expect(core.configPath()).toBe(join(cwd, "env.md"));
    env.FLIGHT_RULES_CONFIG = "changed.md";
    expect(core.configPath()).toBe(join(cwd, "changed.md"));
    expect(createFlightRules({ cwd, env: {} }).configPath()).toBe(discovered);
  });

  it.each(["default", "explicit"])(
    "keeps %s process.env config live after construction",
    (source) => {
      const firstPath = join(cwd, "first.md");
      const secondPath = join(cwd, "second.md");
      writeFileSync(firstPath, configText("github", "acme/first"));
      writeFileSync(secondPath, configText("github", "acme/second"));
      vi.stubEnv("FLIGHT_RULES_CONFIG", firstPath);
      const core =
        source === "default" ? createFlightRules() : createFlightRules({ env: process.env });
      expect(core.configPath()).toBe(firstPath);
      expect(core.config().repo).toBe("acme/first");

      vi.stubEnv("FLIGHT_RULES_CONFIG", secondPath);
      expect(core.configPath()).toBe(secondPath);
      expect(core.config().repo).toBe("acme/second");
    },
  );

  it.each(["default", "explicit"])(
    "observes credentials added, changed and removed from %s process.env after construction",
    (source) => {
      vi.stubEnv("FLIGHT_RULES_CONFIG", writeConfig());
      vi.stubEnv("GITHUB_TOKEN", undefined);
      const core =
        source === "default" ? createFlightRules() : createFlightRules({ env: process.env });
      const octokit = vi.mocked(Octokit);
      octokit.mockClear();
      expect(() => core.tracker()).toThrow("GITHUB_TOKEN environment variable is required");
      expect(octokit).not.toHaveBeenCalled();

      vi.stubEnv("GITHUB_TOKEN", "first-test-token");
      expect(core.tracker()).toBeInstanceOf(GitHubTaskTracker);
      expect(octokit).toHaveBeenLastCalledWith({ auth: "first-test-token" });

      vi.stubEnv("GITHUB_TOKEN", "second-test-token");
      expect(core.tracker()).toBeInstanceOf(GitHubTaskTracker);
      expect(octokit).toHaveBeenLastCalledWith({ auth: "second-test-token" });

      vi.stubEnv("GITHUB_TOKEN", undefined);
      expect(() => core.tracker()).toThrow("GITHUB_TOKEN environment variable is required");
      expect(octokit).toHaveBeenCalledTimes(2);
    },
  );

  it("supports both default and explicitly injected native process.env", () => {
    const path = writeConfig();
    vi.stubEnv("FLIGHT_RULES_CONFIG", path);
    for (const core of [createFlightRules(), createFlightRules({ env: process.env })]) {
      expect(core.configPath()).toBe(path);
      expect(core.config().repo).toBe("acme/proj");
    }
  });

  it("provides git, probe and docs without requiring config", () => {
    const env = { FLIGHT_RULES_HOME: cwd };
    const core = createFlightRules({ cwd, env });
    mkdirSync(join(cwd, "docs"));
    writeFileSync(join(cwd, "docs", "example.md"), "Example");
    expect(core.git()).toBeInstanceOf(NodeGitExecutor);
    expect(core.probe()).toBeInstanceOf(NodeToolProbe);
    expect(core.docs().resolve("example").contents).toBe("Example");
    env.FLIGHT_RULES_HOME = join(cwd, "missing");
    expect(() => core.docs()).toThrow("does not exist or is not a directory");
  });
});

describe("cloneLocator", () => {
  const writeClone = (relative: string, url: string): string => {
    const path = join(cwd, "home", relative);
    mkdirSync(join(path, ".git"), { recursive: true });
    writeFileSync(join(path, ".git", "config"), `[remote "origin"]\n\turl = ${url}\n`);
    return path;
  };

  it("scans the default Developer root without any config, and builds one locator", async () => {
    const path = writeClone("Developer/widget", "git@github.com:acme/widget.git");
    const core = createFlightRules({ cwd });
    expect(await core.cloneLocator().locate("acme/widget")).toMatchObject({ status: "found", paths: [path] });
    expect(core.cloneLocator()).toBe(core.cloneLocator());
  });

  it("scans the configured repositoryRoots and honors the repositories map", async () => {
    const scanned = writeClone("Code/widget", "git@github.com:acme/widget.git");
    const mapped = writeClone("Elsewhere/gadget", "https://github.com/acme/gadget.git");
    mkdirSync(join(cwd, ".claude"), { recursive: true });
    writeFileSync(
      join(cwd, ".claude", "settings.json"),
      JSON.stringify({
        pluginConfigs: {
          "flight-rules@flight-rules": {
            options: { repositoryRoots: ["~/Code"], repositories: { "acme/gadget": mapped } },
          },
        },
      }),
    );
    const locator = createFlightRules({ cwd }).cloneLocator();
    expect(await locator.locate("acme/widget")).toMatchObject({ status: "found", paths: [scanned] });
    expect(await locator.locate("acme/gadget")).toMatchObject({ status: "found", paths: [mapped] });
  });
});

describe("trackerIdentity", () => {
  it("names a GitHub tracker by its lowercased repository", () => {
    writeConfig("github", "Acme/Proj");
    expect(createFlightRules({ cwd, env: {} }).trackerIdentity()).toBe("github:acme/proj");
  });

  it("names a Jira tracker by its lowercased host, with the environment overriding the config and a full URL reduced to the host", () => {
    writeConfig("jira");
    expect(createFlightRules({ cwd, env: {} }).trackerIdentity()).toBe("jira:acme.atlassian.net");
    expect(createFlightRules({ cwd, env: { JIRA_HOST: "https://Other.Atlassian.NET/" } }).trackerIdentity()).toBe("jira:other.atlassian.net");
  });

  it("still names a Jira tracker by its site under an OAuth sign-in", () => {
    writeConfig("jira");
    const env = { JIRA_OAUTH_TOKEN: "oauth-token", JIRA_CLOUD_ID: "11111111-2222-4333-8444-555555555555" };
    const core = createFlightRules({ cwd, env });

    expect(core.tracker()).toBeInstanceOf(JiraTaskTracker);
    expect(core.trackerIdentity()).toBe("jira:acme.atlassian.net");
  });

  it("reports the JIRA_REPORTER_ACCOUNT_ID account on a Jira create", async () => {
    writeConfig("jira");
    const env = { JIRA_TOKEN: "made-up-token", JIRA_EMAIL: "me@acme.com", JIRA_REPORTER_ACCOUNT_ID: " acct-7 " };
    const tracker = createFlightRules({ cwd, env }).tracker();
    const sent: unknown[] = [];
    const client: unknown = Reflect.get(tracker, "client");
    const { request } = client as { request: ReturnType<typeof vi.fn> };
    request.mockImplementation((method: string, path: string, body: unknown) => {
      if (path === "/issue/createmeta/PROJ/issuetypes") return Promise.resolve({ issueTypes: [{ id: "1", name: "Epic" }] });
      if (method === "POST" && path === "/issue") {
        sent.push(body);
        return Promise.resolve({ id: "1", key: "PROJ-1" });
      }
      return Promise.reject(new Error("read unavailable"));
    });

    await expect(tracker.createEpic({ title: "E", body: "b", labels: [] })).rejects.toMatchObject({ id: "PROJ-1" });

    expect(sent).toMatchObject([{ fields: { reporter: { id: "acct-7" } } }]);
  });

  it("ignores JIRA_REPORTER_ACCOUNT_ID on a GitHub create", async () => {
    writeConfig();
    const env = { GITHUB_TOKEN: "made-up-token", JIRA_REPORTER_ACCOUNT_ID: "acct-7" };
    const tracker = createFlightRules({ cwd, env }).tracker();
    const create = vi.fn().mockResolvedValue({
      data: { number: 1, state: "open", labels: [], title: "E", body: "b", updated_at: "2026-01-01T00:00:00Z" },
    });
    const octokit: unknown = Reflect.get(tracker, "octokit");
    Object.assign(octokit as object, { rest: { issues: { create } } });

    const epic = await tracker.createEpic({ title: "E", body: "b", labels: [] });

    expect(create).toHaveBeenCalledTimes(1);
    expect(epic.warnings).toBeUndefined();
  });

  it("builds a GitHub tracker despite a bad JIRA_CLOUD_ID", () => {
    writeConfig();
    const env = { GITHUB_TOKEN: "gh-token", JIRA_OAUTH_TOKEN: "oauth-token", JIRA_CLOUD_ID: "not-an-id" };

    expect(createFlightRules({ cwd, env }).tracker()).toBeInstanceOf(GitHubTaskTracker);
  });

  it("follows an overridden tracker", () => {
    writeConfig("github", "acme/proj");
    expect(createFlightRules({ cwd, env: {} }).trackerIdentity("jira")).toBe("jira:acme.atlassian.net");
  });
});
