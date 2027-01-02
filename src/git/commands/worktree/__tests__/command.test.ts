import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { TicketLifecycleAdvancer } from "../../../../tasks/ticket-lifecycle/ticket-lifecycle-advancer.js";
import type { TicketAdvanceResult } from "../../../../tasks/ticket-lifecycle/ticket-lifecycle.schema.js";
import { MissionMarkerStore } from "../../../../hooks/mission-marker/mission-marker-store.js";
import { MissionRunStore } from "../../../../tasks/mission-run/mission-run-store.js";
import type { MissionRun } from "../../../../tasks/mission-run/mission-run.schema.js";
import { MissionStateFile } from "../../../../tasks/mission-run/mission-state-file.js";
import { NodeGitExecutor } from "../../../git-executor/git-executor.js";
import { PackageInstallError } from "../../../package-installer/package-installer-errors.js";
import type { PackageInstaller } from "../../../package-installer/package-installer.js";
import { createWorktreeCommand } from "../command.js";
import { UnknownWorktreeError, WorktreeHasWorkError } from "../worktree-errors.js";

describe("flight-rules worktree against real repos", () => {
  let root: string;
  let main: string;
  let stdout: string[];
  let stderr: string[];

  const git = (cwd: string, ...args: string[]): string =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" }).trim();
  const install = vi.fn<PackageInstaller["install"]>();

  const run = async (cwd: string, ...args: string[]): Promise<void> => {
    const command = createWorktreeCommand(() => ({}), { cwd: () => cwd, installer: { install }, now: () => new Date("2026-12-01T00:00:00Z") });
    command.exitOverride();
    await command.parseAsync(args, { from: "user" });
  };
  const lastLine = (): Record<string, unknown> => JSON.parse(stdout[stdout.length - 1] ?? "{}") as Record<string, unknown>;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "fr-worktree-cmd-")));
    main = join(root, "main");
    const origin = join(root, "origin.git");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
    execFileSync("git", ["init", "-q", "-b", "main", main]);
    git(main, "config", "user.name", "t");
    git(main, "config", "user.email", "t@t");
    git(main, "config", "commit.gpgsign", "false");
    git(main, "commit", "-q", "--allow-empty", "-m", "root");
    git(main, "remote", "add", "origin", origin);
    git(main, "push", "-q", "origin", "main");
    writeFileSync(join(main, ".gitignore"), ".claude/worktrees/\n");
    git(main, "add", ".gitignore");
    git(main, "commit", "-q", "-m", "ignore");
    git(main, "push", "-q", "origin", "main");

    stdout = [];
    stderr = [];
    install.mockReset().mockResolvedValue("installed");
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => (stdout.push(String(chunk)), true));
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => (stderr.push(String(chunk)), true));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  const add = (cwd = main): Promise<void> => run(cwd, "add", "T-1", "--type", "feat", "--scope", "T-1", "--description", "thing", "--base", "main");

  describe("recording the mission's repository", () => {
    const tracker = "github:acme/widgets";
    const goAhead = { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: "main", bases: {}, subset: null };

    const recording = (cwd: string, env: Record<string, string>, directoryTracker = tracker) => {
      const stateEnv = { FLIGHT_RULES_HOME: join(root, "home"), XDG_STATE_HOME: join(root, "state"), ...env };
      const runs = new MissionRunStore({ env: stateEnv });
      const markers = new MissionMarkerStore({ env: stateEnv });
      const invoke = async (ticket: string): Promise<void> => {
        const command = createWorktreeCommand(() => ({}), {
          cwd: () => cwd,
          installer: { install },
          runs,
          markers,
          env: stateEnv,
          trackerIdentity: () => directoryTracker,
        });
        command.exitOverride();
        await command.parseAsync(["add", ticket, "--type", "feat", "--scope", ticket, "--base", "main", "--mission", "epic", "7"], { from: "user" });
      };
      return { runs, markers, invoke };
    };

    beforeEach(() => {
      const origin = join(root, "origin.git");
      git(main, "config", "remote.origin.url", "https://github.com/Acme/Widgets.git");
      git(main, "config", `url.${origin}.insteadOf`, "https://github.com/Acme/Widgets.git");
    });

    it("adds the repository and main checkout to the run and the marker once per repository", async () => {
      const { runs, markers, invoke } = recording(main, { CLAUDE_CODE_SESSION_ID: "sess-1" });
      runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "7", goAhead, settled: [], held: { at: "2026-12-07T12:00:00Z", by: null } });
      markers.write({ v: 1, harness: "claude-code", sessionId: "sess-1", scope: "epic", id: "7", repositoryRoot: join(root, "elsewhere"), startedAt: "2026-12-10T00:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });

      await invoke("T-1");
      await invoke("T-2");

      const expected = [{ repository: "acme/widgets", mainCheckout: main }];
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "7" })?.repositories).toEqual(expected);
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "7" })?.held).toEqual({ at: "2026-12-07T12:00:00Z", by: null });
      expect(markers.read("claude-code", "sess-1")?.repositories).toEqual(expected);
    });

    it("keys the run by the marker's tracker identity, not the directory's", async () => {
      const { runs, markers, invoke } = recording(main, { CLAUDE_CODE_SESSION_ID: "sess-1" }, "github:other/repo");
      runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "7", goAhead, settled: [] });
      markers.write({ v: 1, harness: "claude-code", sessionId: "sess-1", scope: "epic", id: "7", trackerIdentity: tracker, startedAt: "2026-12-10T00:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });

      await invoke("T-1");

      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "7" })?.repositories).toEqual([{ repository: "acme/widgets", mainCheckout: main }]);
    });

    it("falls back to the directory's tracker identity when no marker matches", async () => {
      const { runs, invoke } = recording(main, { CLAUDE_CODE_SESSION_ID: "sess-1" }, tracker);
      runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "7", goAhead, settled: [] });

      await invoke("T-1");

      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "7" })?.repositories).toEqual([{ repository: "acme/widgets", mainCheckout: main }]);
    });

    it("keeps both repositories when another write lands between reading and persisting", async () => {
      const { runs, markers, invoke } = recording(main, { CLAUDE_CODE_SESSION_ID: "sess-1" });
      runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "7", goAhead, settled: [] });
      markers.write({ v: 1, harness: "claude-code", sessionId: "sess-1", scope: "epic", id: "7", trackerIdentity: tracker, startedAt: "2026-12-10T00:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });
      const other = { repository: "acme/other", mainCheckout: join(root, "other") };
      const realRunWrite = runs.write.bind(runs);
      const realMarkerWrite = markers.write.bind(markers);
      let runClobbered = false;
      let markerClobbered = false;
      vi.spyOn(runs, "write").mockImplementation((run) => {
        realRunWrite(run);
        if (runClobbered) return;
        runClobbered = true;
        realRunWrite({ ...run, repositories: [other] });
      });
      vi.spyOn(markers, "write").mockImplementation((marker) => {
        realMarkerWrite(marker);
        if (markerClobbered) return;
        markerClobbered = true;
        realMarkerWrite({ ...marker, repositories: [other] });
      });

      await invoke("T-1");

      const expected = [other, { repository: "acme/widgets", mainCheckout: main }];
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "7" })?.repositories).toEqual(expected);
      expect(markers.read("claude-code", "sess-1")?.repositories).toEqual(expected);
    });

    it("moves a legacy run stored under another checkout to the tracker key, with the repository added", async () => {
      const { runs, invoke } = recording(main, { CLAUDE_CODE_SESSION_ID: "sess-1" });
      const repositoryRoot = join(root, "legacy");
      mkdirSync(runs.folder(), { recursive: true });
      writeFileSync(join(runs.folder(), new MissionStateFile().fileName([repositoryRoot, "epic", "7"])), JSON.stringify({ v: 1, repositoryRoot, scope: "epic", id: "7", goAhead, settled: [] }));

      await invoke("T-1");

      const expected: MissionRun = { v: 2, trackerIdentity: tracker, scope: "epic", id: "7", goAhead, settled: [], repositories: [{ repository: "acme/widgets", mainCheckout: main }] };
      const stored = readdirSync(runs.folder()).map((name) => JSON.parse(readFileSync(join(runs.folder(), name), "utf8")) as unknown);
      expect(stored).toEqual([expected]);
    });

    it("records the repository when the worktree already exists", async () => {
      const { runs, markers, invoke } = recording(main, { CLAUDE_CODE_SESSION_ID: "sess-1" });
      runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "7", goAhead, settled: [] });
      markers.write({ v: 1, harness: "claude-code", sessionId: "sess-1", scope: "epic", id: "7", trackerIdentity: tracker, startedAt: "2026-12-10T00:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });
      await add();
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "7" })?.repositories).toBeUndefined();

      await invoke("T-1");

      const expected = [{ repository: "acme/widgets", mainCheckout: main }];
      expect(lastLine()["worktree"]).toBe("existing");
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "7" })?.repositories).toEqual(expected);
      expect(markers.read("claude-code", "sess-1")?.repositories).toEqual(expected);
    });

    it("warns that the repository was not recorded when its origin cannot be read, and still adds the worktree", async () => {
      const { runs, invoke } = recording(main, { CLAUDE_CODE_SESSION_ID: "sess-1" });
      runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "7", goAhead, settled: [] });
      git(main, "config", "--unset-all", `url.${join(root, "origin.git")}.insteadOf`);
      git(main, "config", "remote.origin.url", join(root, "origin.git"));

      await invoke("T-1");

      expect(stderr).toContain(`warning: ${main} was not recorded on the mission: its origin remote is missing or not a recognised repository URL\n`);
      expect(lastLine()["worktree"]).toBe("added");
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "7" })?.repositories).toBeUndefined();
    });

    it("leaves a mission without a run or a marker alone and still adds the worktree", async () => {
      const { runs, markers, invoke } = recording(main, {});
      await invoke("T-1");
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "7" })).toBeUndefined();
      expect(markers.read("claude-code", "sess-1")).toBeUndefined();
      expect(lastLine()["worktree"]).toBe("added");
    });
  });

  it("adds a worktree on a branch cut from the fetched origin/main without moving the base", async () => {
    const other = join(root, "other");
    execFileSync("git", ["clone", "-q", join(root, "origin.git"), other]);
    git(other, "commit", "-q", "--allow-empty", "-m", "newer");
    git(other, "push", "-q", "origin", "main");
    const mainHead = git(main, "rev-parse", "main");

    await add();

    const path = join(main, ".claude", "worktrees", "T-1");
    expect(lastLine()).toEqual({ worktree: "added", ticket: "T-1", path, branch: "feat/T-1-thing", base: "main", install: "installed" });
    expect(git(path, "rev-parse", "--abbrev-ref", "HEAD")).toBe("feat/T-1-thing");
    expect(git(path, "rev-parse", "HEAD")).toBe(git(main, "rev-parse", "origin/main"));
    expect(git(path, "rev-parse", "HEAD")).not.toBe(mainHead);
    expect(git(main, "rev-parse", "main")).toBe(mainHead);
    expect(() => git(path, "rev-parse", "--abbrev-ref", "@{u}")).toThrow();
    expect(install).toHaveBeenCalledWith(path);
    expect(stderr.join("")).not.toContain("gitignored");
  });

  it("returns the same worktree when add is repeated", async () => {
    await add();
    install.mockClear();
    await add();
    expect(lastLine()).toMatchObject({ worktree: "existing", ticket: "T-1" });
    expect(install).not.toHaveBeenCalled();
    expect(git(main, "worktree", "list", "--porcelain").match(/^worktree /gm)).toHaveLength(2);
  });

  it("leaves flight-rules git checkout in the new worktree a no-op", async () => {
    await add();
    const path = join(main, ".claude", "worktrees", "T-1");
    const start = await new NodeGitExecutor({ cwd: path }).startBranch({ type: "feat", scope: "T-1", description: "thing" });
    expect(start).toEqual({ branch: "feat/T-1-thing", renamedFrom: null });
  });

  describe("moving the ticket to in progress", () => {
    const moved: TicketAdvanceResult = { id: "T-1", event: "started", outcome: "moved", from: "To Do", moved: ["In Progress"], reason: null };
    const runWith = async (advance: Mock<TicketLifecycleAdvancer["advance"]>, ...args: string[]): Promise<void> => {
      const command = createWorktreeCommand(() => ({}), { cwd: () => main, installer: { install }, getAdvancer: () => ({ advance }) });
      command.exitOverride();
      await command.parseAsync(args, { from: "user" });
    };
    const addArgs = ["add", "T-1", "--type", "feat", "--scope", "T-1", "--description", "thing", "--base", "main"];

    it("moves the ticket once the worktree exists and reports it", async () => {
      const advance = vi.fn<TicketLifecycleAdvancer["advance"]>().mockResolvedValue(moved);
      await runWith(advance, ...addArgs);
      expect(advance).toHaveBeenCalledWith("T-1", "started");
      expect(lastLine()).toMatchObject({ worktree: "added", ticketStatus: moved });
    });

    it("also moves it when the worktree already exists", async () => {
      const advance = vi.fn<TicketLifecycleAdvancer["advance"]>().mockResolvedValue(moved);
      await add();
      await runWith(advance, ...addArgs);
      expect(lastLine()).toMatchObject({ worktree: "existing", ticketStatus: moved });
    });

    it("keeps the worktree and warns when the ticket cannot move", async () => {
      const advance = vi.fn<TicketLifecycleAdvancer["advance"]>().mockRejectedValue(new Error("tracker down"));
      await runWith(advance, ...addArgs);
      expect(existsSync(join(main, ".claude", "worktrees", "T-1"))).toBe(true);
      expect(lastLine()).toMatchObject({ worktree: "added", ticketStatus: { outcome: "failed", reason: "tracker down" } });
      expect(stderr.join("")).toContain("warning: ticket T-1 did not move to in progress: tracker down");
    });

    it("leaves the ticket alone with --no-advance", async () => {
      const advance = vi.fn<TicketLifecycleAdvancer["advance"]>();
      await runWith(advance, ...addArgs, "--no-advance");
      expect(advance).not.toHaveBeenCalled();
      expect(lastLine()).not.toHaveProperty("ticketStatus");
    });
  });

  it("warns on stderr when the worktree root is not gitignored", async () => {
    writeFileSync(join(main, ".gitignore"), "");
    await add();
    expect(stderr.join("")).toContain("not gitignored");
  });

  it("honours a configured worktree root", async () => {
    const command = createWorktreeCommand(() => ({ worktreeRoot: "trees" }), { cwd: () => main, installer: { install } });
    command.exitOverride();
    await command.parseAsync(["add", "T-2", "--type", "fix", "--scope", "T-2", "--base", "main"], { from: "user" });
    expect(existsSync(join(main, "trees", "T-2"))).toBe(true);
  });

  it("rejects a ticket id that could escape the worktree root", async () => {
    await expect(run(main, "add", "../x", "--type", "feat", "--scope", "x", "--base", "main")).rejects.toThrow();
  });

  it("records the worktree before installing, so a failed install can still be removed", async () => {
    install.mockRejectedValue(new PackageInstallError({ manager: "pnpm", directory: "x" }));
    await expect(add()).rejects.toBeInstanceOf(PackageInstallError);
    stdout = [];
    await run(main, "list");
    expect(lastLine()).toMatchObject({ worktrees: [{ ticket: "T-1", exists: true }] });
    await run(main, "remove", "T-1");
    expect(lastLine()).toMatchObject({ worktree: "removed", ticket: "T-1" });
  });

  it("lists registry entries with whether the directory exists, from the main checkout and from a worktree", async () => {
    await add();
    const path = join(main, ".claude", "worktrees", "T-1");
    stdout = [];
    await run(path, "list");
    expect(lastLine()).toEqual({
      worktrees: [{ ticket: "T-1", path, branch: "feat/T-1-thing", base: "main", createdAt: "2026-12-01T00:00:00.000Z", exists: true }],
    });
    rmSync(path, { recursive: true });
    await run(main, "list");
    expect(lastLine()).toMatchObject({ worktrees: [{ exists: false }] });
  });

  it("stores the registry in the common git dir with a path relative to the main checkout", async () => {
    await add();
    const file = join(main, ".git", "flight-rules", "worktrees.json");
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ v: 1, worktrees: [{ ticket: "T-1", path: join(".claude", "worktrees", "T-1") }] });
  });

  it("removes a clean worktree and drops its entry", async () => {
    await add();
    await run(main, "remove", "T-1");
    expect(existsSync(join(main, ".claude", "worktrees", "T-1"))).toBe(false);
    stdout = [];
    await run(main, "list");
    expect(lastLine()).toEqual({ worktrees: [] });
  });

  it("refuses a dirty worktree and points at worktree sweep", async () => {
    await add();
    const path = join(main, ".claude", "worktrees", "T-1");
    writeFileSync(join(path, "wip.txt"), "x");
    const failure = await run(main, "remove", "T-1").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(WorktreeHasWorkError);
    expect((failure as Error).message).toContain("worktree sweep");
    expect(existsSync(path)).toBe(true);
  });

  it("refuses a worktree with unpushed commits", async () => {
    await add();
    const path = join(main, ".claude", "worktrees", "T-1");
    git(path, "commit", "-q", "--allow-empty", "-m", "work");
    const failure = await run(main, "remove", "T-1").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(WorktreeHasWorkError);
    expect((failure as Error).message).toContain("worktree sweep");
    git(path, "push", "-q", "-u", "origin", "feat/T-1-thing");
    await run(main, "remove", "T-1");
    expect(existsSync(path)).toBe(false);
  });

  it("forgets a worktree whose directory is already gone", async () => {
    await add();
    rmSync(join(main, ".claude", "worktrees", "T-1"), { recursive: true });
    await run(main, "remove", "T-1");
    expect(lastLine()).toMatchObject({ worktree: "removed" });
    expect(git(main, "worktree", "list", "--porcelain").match(/^worktree /gm)).toHaveLength(1);
  });

  it("re-adds a ticket whose directory was deleted", async () => {
    await add();
    git(main, "worktree", "remove", join(main, ".claude", "worktrees", "T-1"));
    mkdirSync(join(main, ".claude", "worktrees"), { recursive: true });
    await add();
    expect(lastLine()).toMatchObject({ worktree: "added" });
  });

  it("re-adds a removed ticket onto its existing branch", async () => {
    await add();
    const path = join(main, ".claude", "worktrees", "T-1");
    await run(main, "remove", "T-1");
    await add();
    expect(lastLine()).toMatchObject({ worktree: "added", branch: "feat/T-1-thing" });
    expect(git(path, "rev-parse", "--abbrev-ref", "HEAD")).toBe("feat/T-1-thing");
  });

  it("re-adds a ticket whose branch exists only on origin, tracking it, after the local branch is gone", async () => {
    await add();
    const path = join(main, ".claude", "worktrees", "T-1");
    git(path, "commit", "-q", "--allow-empty", "-m", "work");
    git(path, "push", "-q", "-u", "origin", "feat/T-1-thing");
    const pushed = git(path, "rev-parse", "HEAD");
    await run(main, "remove", "T-1");
    git(main, "branch", "-q", "-D", "feat/T-1-thing");

    await add();

    expect(lastLine()).toMatchObject({ worktree: "added", branch: "feat/T-1-thing" });
    expect(git(path, "rev-parse", "HEAD")).toBe(pushed);
    expect(git(path, "rev-parse", "--abbrev-ref", "@{u}")).toBe("origin/feat/T-1-thing");
  });

  describe("add --branch", () => {
    const addBranch = (...extra: string[]): Promise<void> => run(main, "add", "T-1", "--branch", "legacy/odd-name", "--base", "main", ...extra);
    const path = (): string => join(main, ".claude", "worktrees", "T-1");

    it("attaches an existing local branch without creating one from the base", async () => {
      git(main, "checkout", "-q", "-b", "legacy/odd-name");
      git(main, "commit", "-q", "--allow-empty", "-m", "local work");
      git(main, "checkout", "-q", "main");
      const tip = git(main, "rev-parse", "legacy/odd-name");

      await addBranch("--mission", "epic", "100");

      expect(lastLine()).toMatchObject({ worktree: "added", ticket: "T-1", branch: "legacy/odd-name", base: "main" });
      expect(git(path(), "rev-parse", "--abbrev-ref", "HEAD")).toBe("legacy/odd-name");
      expect(git(path(), "rev-parse", "HEAD")).toBe(tip);
      await run(main, "list");
      expect(lastLine()).toMatchObject({ worktrees: [{ ticket: "T-1", branch: "legacy/odd-name", missionScope: "epic", missionId: "100" }] });
    });

    it("checks out an origin-only branch with tracking", async () => {
      const other = join(root, "other");
      execFileSync("git", ["clone", "-q", join(root, "origin.git"), other]);
      git(other, "checkout", "-q", "-b", "legacy/odd-name");
      git(other, "commit", "-q", "--allow-empty", "-m", "remote work");
      git(other, "push", "-q", "origin", "legacy/odd-name");
      const tip = git(other, "rev-parse", "HEAD");

      await addBranch();

      expect(git(path(), "rev-parse", "HEAD")).toBe(tip);
      expect(git(path(), "rev-parse", "--abbrev-ref", "@{u}")).toBe("origin/legacy/odd-name");
      await run(main, "remove", "T-1");
      expect(existsSync(path())).toBe(false);
    });

    it("fails for a branch that exists nowhere and leaves no worktree or registry entry", async () => {
      await expect(addBranch()).rejects.toThrow(/exists neither locally nor on origin/);

      expect(existsSync(path())).toBe(false);
      expect(git(main, "branch", "--list", "legacy/odd-name")).toBe("");
      await run(main, "list");
      expect(lastLine()).toEqual({ worktrees: [] });
    });

    it.each([["--type", "feat"], ["--scope", "T-1"], ["--description", "thing"]])("rejects --branch together with %s", async (flag, value) => {
      await expect(addBranch(flag, value)).rejects.toThrow(/cannot be combined/);
      expect(existsSync(path())).toBe(false);
    });

    it("still requires --type and --scope without --branch", async () => {
      await expect(run(main, "add", "T-1", "--base", "main")).rejects.toThrow(/--type and --scope/);
    });
  });

  it("records the mission a worktree was added for so a mission sweep finds it", async () => {
    await run(main, "add", "T-1", "--type", "feat", "--scope", "T-1", "--description", "thing", "--base", "main", "--mission", "epic", "100");
    stdout = [];

    await run(main, "sweep", "--mission", "epic", "100");

    expect(lastLine()).toMatchObject({ worktree: "swept", removed: [{ ticket: "T-1" }] });
    expect(existsSync(join(main, ".claude", "worktrees", "T-1"))).toBe(false);
  });

  it("sweeps a dirty worktree onto a park branch and lists it in the output", async () => {
    await add();
    const path = join(main, ".claude", "worktrees", "T-1");
    writeFileSync(join(path, "wip.txt"), "x");

    await run(main, "sweep", "--ticket", "T-1");

    const output = lastLine() as { removed: unknown[]; parked: { branch: string }[] };
    expect(output.removed).toHaveLength(1);
    expect(output.parked[0]?.branch).toMatch(/^chore\/T-1-park-\d{14}$/);
    expect(git(main, "show", `${output.parked[0]?.branch ?? ""}:wip.txt`)).toBe("x");
    expect(existsSync(path)).toBe(false);
  });

  it("refuses to sweep the worktree it is run from", async () => {
    await add();
    const path = join(main, ".claude", "worktrees", "T-1");

    await run(path, "sweep", "--ticket", "T-1");

    expect(lastLine()).toMatchObject({ worktree: "swept", removed: [], skipped: [{ ticket: "T-1" }] });
    expect(existsSync(path)).toBe(true);
  });

  it("rejects a --mission that is not a scope and an id", async () => {
    await expect(run(main, "sweep", "--mission", "sprint", "1")).rejects.toThrow("--mission");
  });

  it("prunes entries whose directory is gone", async () => {
    await add();
    rmSync(join(main, ".claude", "worktrees", "T-1"), { recursive: true });

    await run(main, "prune");

    expect(lastLine()).toMatchObject({ worktree: "pruned", forgotten: [{ ticket: "T-1" }] });
    stdout = [];
    await run(main, "list");
    expect(lastLine()).toEqual({ worktrees: [] });
  });

  it("rejects an unknown ticket", async () => {
    await expect(run(main, "remove", "T-9")).rejects.toBeInstanceOf(UnknownWorktreeError);
  });
});
