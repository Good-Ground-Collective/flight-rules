import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFlightRules } from "../../flight-rules/flight-rules.js";
import { createGitCommand } from "../../git/commands/commit/command.js";
import { LaunchOperationAccessPolicy, MapOperationRegistry } from "../operation-registry.js";

let root: string;
let repo: string;
let bare: string;
let env: Record<string, string>;

const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", env }).trim();

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "fr-git-config-ops-"));
  repo = join(root, "repo");
  bare = join(root, "remote.git");
  mkdirSync(repo);
  env = { ...process.env, HOME: join(root, "home"), FLIGHT_RULES_HOST: "codex" };
  mkdirSync(join(root, "home"), { recursive: true });
  git(root, "init", "--bare", "-q", bare);
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.name", "Test User");
  git(repo, "config", "user.email", "test@example.com");
  git(repo, "remote", "add", "origin", bare);
  writeFileSync(join(repo, "tracked.txt"), "start\n");
  git(repo, "add", "tracked.txt");
  git(repo, "commit", "-q", "-m", "initial");
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("git and configuration operations", () => {
  it.each(["default", "explicit"])(
    "keeps git bound to %s process.env at launch after environment mutation",
    async (source) => {
      vi.stubEnv("HOME", env["HOME"]);
      vi.stubEnv("GIT_DIR", undefined);
      vi.stubEnv("GIT_AUTHOR_NAME", "Launch Author");
      vi.stubEnv("GIT_AUTHOR_EMAIL", "launch-author@example.com");
      vi.stubEnv("GIT_COMMITTER_NAME", "Launch Committer");
      vi.stubEnv("GIT_COMMITTER_EMAIL", "launch-committer@example.com");
      const core =
        source === "default"
          ? createFlightRules({ cwd: repo })
          : createFlightRules({ cwd: repo, env: process.env });

      vi.stubEnv("GIT_DIR", bare);
      vi.stubEnv("GIT_AUTHOR_NAME", "Changed Author");
      vi.stubEnv("GIT_AUTHOR_EMAIL", "changed-author@example.com");
      vi.stubEnv("GIT_COMMITTER_NAME", "Changed Committer");
      vi.stubEnv("GIT_COMMITTER_EMAIL", "changed-committer@example.com");
      const registry = new MapOperationRegistry({
        operations: core.gitConfigOperations().operations(),
        policy: new LaunchOperationAccessPolicy({ allowedEffects: ["write", "process"] }),
      });
      writeFileSync(join(repo, "tracked.txt"), "changed after launch\n");

      await expect(
        registry.invoke("git-commit", {
          type: "fix",
          scope: "context",
          description: "retain launch environment",
          files: ["tracked.txt"],
        }),
      ).resolves.toMatchObject({
        status: "success",
        data: { sha: expect.stringMatching(/^[a-f0-9]{40,}$/) },
      });
      expect(git(repo, "log", "-1", "--format=%an <%ae>%n%cn <%ce>")).toBe(
        "Launch Author <launch-author@example.com>\nLaunch Committer <launch-committer@example.com>",
      );
      expect(git(repo, "show", "HEAD:tracked.txt")).toBe("changed after launch");
      expect(git(bare, "rev-list", "--all", "--count")).toBe("0");
      expect(process.env["GIT_DIR"]).toBe(bare);
      expect(process.env["GIT_AUTHOR_NAME"]).toBe("Changed Author");
    },
  );

  it("runs all seven routes through validated shared handlers", async () => {
    const core = createFlightRules({ cwd: repo, env });
    const registry = new MapOperationRegistry({
      operations: core.gitConfigOperations().operations(),
      policy: new LaunchOperationAccessPolicy({
        allowedEffects: ["read", "write", "network", "process"],
      }),
    });

    await expect(
      registry.invoke("config-set", { key: "repo", values: ["acme/project"] }),
    ).resolves.toMatchObject({
      status: "success",
      data: {
        key: "repo",
        scope: "local",
        path: join(repo, ".agents", "flight-rules.settings.local.json"),
      },
    });
    await expect(
      registry.invoke("config-set", { key: "repo", values: ["acme/project"], scope: "project" }),
    ).resolves.toMatchObject({
      status: "success",
      data: { warning: expect.stringContaining("also set in local scope") },
    });
    await expect(
      registry.invoke("config-unset", { key: "repo", scope: "local" }),
    ).resolves.toMatchObject({
      status: "success",
      data: { key: "repo", scope: "local" },
    });
    await expect(
      registry.invoke("branch-name", { type: "feat", scope: "FRT-260", description: "context" }),
    ).resolves.toEqual({
      status: "success",
      data: { branch: "feat/FRT-260-context" },
    });
    await expect(
      registry.invoke("commit-message", { type: "fix", scope: "FRT-260", description: "bind git" }),
    ).resolves.toMatchObject({
      status: "success",
      data: { message: expect.stringContaining("fix(FRT-260): bind git") },
    });

    writeFileSync(join(repo, "tracked.txt"), "changed\n");
    await expect(
      registry.invoke("git-commit", {
        type: "fix",
        scope: "FRT-260",
        description: "bind git",
        files: ["tracked.txt"],
      }),
    ).resolves.toMatchObject({
      status: "success",
      data: { sha: expect.stringMatching(/^[a-f0-9]{40,}$/) },
    });
    await expect(
      registry.invoke("git-checkout", { type: "feat", scope: "FRT-260", description: "context" }),
    ).resolves.toMatchObject({
      status: "success",
      data: { branch: "feat/FRT-260-context", from: null },
    });
    await expect(registry.invoke("git-push", {})).resolves.toMatchObject({
      status: "success",
      data: { branch: "feat/FRT-260-context", remote: "origin", setUpstream: true },
    });
  });

  it("merges a ref and reports a conflict as MergeConflictError", async () => {
    const core = createFlightRules({ cwd: repo, env });
    const registry = new MapOperationRegistry({
      operations: core.gitConfigOperations().operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["write", "process"] }),
    });
    git(repo, "checkout", "-q", "-b", "topic");
    writeFileSync(join(repo, "tracked.txt"), "topic\n");
    git(repo, "commit", "-q", "-am", "topic edit");
    git(repo, "checkout", "-q", "main");

    await expect(registry.invoke("git-merge", { ref: "topic" })).resolves.toMatchObject({
      status: "success",
      data: { ref: "topic", fastForward: true, upToDate: false, continued: false },
    });

    git(repo, "checkout", "-q", "-b", "other", "HEAD~1");
    writeFileSync(join(repo, "tracked.txt"), "other\n");
    git(repo, "commit", "-q", "-am", "other edit");
    await expect(registry.invoke("git-merge", { ref: "topic" })).resolves.toMatchObject({
      status: "error",
      error: { name: "MergeConflictError", message: expect.stringContaining("tracked.txt") },
    });
  });

  it("rejects a merge ref that looks like an option before running git", async () => {
    const core = createFlightRules({ cwd: repo, env });
    const registry = new MapOperationRegistry({
      operations: core.gitConfigOperations().operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["write", "process"] }),
    });
    const head = git(repo, "rev-parse", "HEAD");

    await expect(registry.invoke("git-merge", { ref: "--squash" })).rejects.toThrow(
      "ref must not start with '-'",
    );
    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
  });

  it("keeps config writes within launch-authorized scopes and roots", async () => {
    const outside = join(root, "outside");
    mkdirSync(outside);
    const core = createFlightRules({
      cwd: repo,
      env,
      configWritePolicy: { scopes: ["local"], roots: [repo] },
    });
    const registry = new MapOperationRegistry({
      operations: core.gitConfigOperations().operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["write", "process"] }),
    });

    await expect(
      registry.invoke("config-set", { key: "repo", values: ["acme/project"], scope: "user" }),
    ).resolves.toMatchObject({
      status: "error",
      error: { name: "LaunchConfigOperationDeniedError" },
    });
    await expect(
      registry.invoke("config-set", { key: "repo", values: ["acme/project"], scope: "file" }),
    ).resolves.toMatchObject({
      status: "error",
      error: { name: "LaunchConfigOperationDeniedError" },
    });
    const escapingCore = createFlightRules({
      cwd: repo,
      env,
      configWritePolicy: { scopes: ["local"], roots: [outside] },
    });
    const escapingRegistry = new MapOperationRegistry({
      operations: escapingCore.gitConfigOperations().operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["write", "process"] }),
    });
    await expect(
      escapingRegistry.invoke("config-set", {
        key: "repo",
        values: ["acme/project"],
        scope: "local",
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { name: "LaunchConfigOperationDeniedError" },
    });
  });

  it("rejects a dangling settings symlink before creating its outside target", async () => {
    const settingsDirectory = join(repo, ".agents");
    const outsideTarget = join(root, "outside", "settings.json");
    mkdirSync(settingsDirectory);
    symlinkSync(outsideTarget, join(settingsDirectory, "flight-rules.settings.local.json"));
    const core = createFlightRules({
      cwd: repo,
      env,
      configWritePolicy: { scopes: ["local"], roots: [repo] },
    });
    const registry = new MapOperationRegistry({
      operations: core.gitConfigOperations().operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["write", "process"] }),
    });

    await expect(
      registry.invoke("config-set", { key: "repo", values: ["acme/project"], scope: "local" }),
    ).resolves.toMatchObject({
      status: "error",
      error: { name: "LaunchConfigOperationDeniedError" },
    });
    expect(existsSync(outsideTarget)).toBe(false);
  });

  it("keeps authorized roots fixed when the checkout path is replaced", async () => {
    const outsideSettingsDirectory = join(root, "outside", ".agents");
    const outsideSettingsPath = join(outsideSettingsDirectory, "flight-rules.settings.local.json");
    mkdirSync(outsideSettingsDirectory, { recursive: true });
    writeFileSync(outsideSettingsPath, '{"repo":"acme/original"}\n');

    const core = createFlightRules({
      cwd: repo,
      env,
      configWritePolicy: { scopes: ["local"], roots: [repo] },
    });
    const registry = new MapOperationRegistry({
      operations: core.gitConfigOperations().operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["write", "process"] }),
    });

    renameSync(repo, join(root, "original-repo"));
    symlinkSync(join(root, "outside"), repo, "dir");

    for (const operation of ["config-set", "config-unset"] as const) {
      await expect(
        registry.invoke(
          operation,
          operation === "config-set"
            ? { key: "repo", values: ["acme/changed"], scope: "local" }
            : { key: "repo", scope: "local" },
        ),
      ).resolves.toMatchObject({
        status: "error",
        error: { name: "LaunchConfigOperationDeniedError" },
      });
    }

    expect(readFileSync(outsideSettingsPath, "utf8")).toBe('{"repo":"acme/original"}\n');
  });

  it("runs concurrent git instances from their own launch checkout", async () => {
    const second = join(root, "second");
    mkdirSync(second);
    git(second, "init", "-q", "-b", "other");
    git(
      second,
      "-c",
      "user.name=Test User",
      "-c",
      "user.email=test@example.com",
      "commit",
      "--allow-empty",
      "-q",
      "-m",
      "initial",
    );
    const firstCore = createFlightRules({ cwd: repo, env });
    const secondCore = createFlightRules({ cwd: second, env });
    const originalCwd = process.cwd();
    process.chdir(root);
    try {
      const branches = await Promise.all([
        firstCore.git().getCurrentBranch(),
        secondCore.git().getCurrentBranch(),
      ]);
      expect(branches).toEqual(["main", "other"]);
      expect(process.cwd()).toBe(realpathSync(root));
    } finally {
      process.chdir(originalCwd);
    }
  });
});

describe("git-commit --all and --amend", () => {
  const registryFor = () =>
    new MapOperationRegistry({
      operations: createFlightRules({ cwd: repo, env }).gitConfigOperations().operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["write", "process"] }),
    });
  const message = { type: "fix", scope: "FRT-1", description: "first pass" };

  it("commits tracked changes with --all and leaves untracked files out", async () => {
    writeFileSync(join(repo, "tracked.txt"), "changed\n");
    writeFileSync(join(repo, "untracked.txt"), "u\n");
    await expect(registryFor().invoke("git-commit", { ...message, all: true })).resolves.toMatchObject({
      status: "success",
      data: { amended: false },
    });
    expect(git(repo, "show", "--name-only", "--format=", "HEAD")).toBe("tracked.txt");
  });

  it("rejects --all together with files at the operation schema", async () => {
    writeFileSync(join(repo, "tracked.txt"), "changed\n");
    const before = git(repo, "rev-parse", "HEAD");
    await expect(
      registryFor().invoke("git-commit", { ...message, all: true, files: ["tracked.txt"] }),
    ).rejects.toThrow(/all cannot be combined with files/);
    expect(git(repo, "rev-parse", "HEAD")).toBe(before);
  });

  it("keeps HEAD's message with a bare --amend and changes the SHA but not the parent", async () => {
    const parent = git(repo, "rev-parse", "HEAD");
    const registry = registryFor();
    writeFileSync(join(repo, "tracked.txt"), "first\n");
    await registry.invoke("git-commit", { ...message, all: true });
    const first = git(repo, "rev-parse", "HEAD");
    writeFileSync(join(repo, "tracked.txt"), "more\n");
    const result = await registry.invoke("git-commit", { amend: true, all: true });
    expect(result).toMatchObject({
      status: "success",
      data: { amended: true, message: expect.stringContaining("fix(FRT-1): first pass") },
    });
    expect(git(repo, "rev-parse", "HEAD")).not.toBe(first);
    expect(git(repo, "rev-parse", "HEAD~1")).toBe(parent);
  });

  it("rebuilds the message when message flags are given", async () => {
    const registry = registryFor();
    writeFileSync(join(repo, "tracked.txt"), "first\n");
    await registry.invoke("git-commit", { ...message, all: true });
    await expect(
      registry.invoke("git-commit", {
        type: "feat",
        scope: "FRT-2",
        description: "second pass",
        amend: true,
      }),
    ).resolves.toMatchObject({ status: "success", data: { amended: true } });
    expect(git(repo, "log", "-1", "--format=%s")).toBe("feat(FRT-2): second pass");
  });

  it("requires the full type, scope and description set when amending with a message flag", async () => {
    const before = git(repo, "rev-parse", "HEAD");
    await expect(
      registryFor().invoke("git-commit", { amend: true, type: "fix" }),
    ).rejects.toThrow(/scope is required/);
    expect(git(repo, "rev-parse", "HEAD")).toBe(before);
  });

  it("refuses to amend a published HEAD, and gives git-commit no force input", async () => {
    git(repo, "push", "-q", "origin", "main");
    git(repo, "fetch", "-q", "origin");
    const registry = registryFor();
    const before = git(repo, "rev-parse", "HEAD");
    const refused = await registry.invoke("git-commit", { amend: true });
    expect(refused.status).not.toBe("success");
    expect(git(repo, "rev-parse", "HEAD")).toBe(before);
    await expect(registry.invoke("git-commit", { amend: true, force: true })).rejects.toThrow();
    expect(git(repo, "rev-parse", "HEAD")).toBe(before);
    const commit = registry.admitted().find((operation) => operation.id === "git-commit");
    expect(commit?.input?.map((field) => field.name)).not.toContain("force");
  });

  it("lets the CLI amend a published HEAD with --force", async () => {
    git(repo, "push", "-q", "origin", "main");
    git(repo, "fetch", "-q", "origin");
    const before = git(repo, "rev-parse", "HEAD");
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const executor = createFlightRules({ cwd: repo, env }).git();
    const run = (args: string[]) => createGitCommand(registryFor(), () => executor).parseAsync(args, { from: "user" });
    await expect(run(["commit", "--amend"])).rejects.toThrow();
    expect(git(repo, "rev-parse", "HEAD")).toBe(before);
    writeFileSync(join(repo, "forced.txt"), "forced\n");
    await run(["commit", "--amend", "--force", "--file", "forced.txt"]);
    write.mockRestore();
    expect(git(repo, "rev-parse", "HEAD")).not.toBe(before);
  });

  it("gives git-push no force input, so MCP callers cannot force a push", async () => {
    const registry = new MapOperationRegistry({
      operations: createFlightRules({ cwd: repo, env }).gitConfigOperations().operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network", "process"] }),
    });
    const push = registry.admitted().find((operation) => operation.id === "git-push");

    expect(push?.input?.map((field) => field.name)).toEqual(["remote", "setUpstream"]);
    await expect(registry.invoke("git-push", { force: true })).rejects.toThrow();
  });
});
