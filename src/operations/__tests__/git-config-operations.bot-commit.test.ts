import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGitCommand } from "../../git/commands/commit/command.js";
import { NodeGitExecutor } from "../../git/git-executor/git-executor.js";
import type { CommitAttribution } from "../../git/git-executor/commit-attribution.schema.js";
import type { ActingIdentity } from "../../github-app/acting-identity.schema.js";
import { ActingCommitAttribution } from "../../github-app/acting-commit-attribution.js";
import type { SignedPusher } from "../../git/signed-push/signed-pusher.js";
import { SignedPushForceRefusedError } from "../../git/signed-push/signed-push-errors.js";
import { ConfigStore, configScopes } from "../../shared/config-store.js";
import { DefaultGitConfigOperations } from "../git-config-operations.js";
import { LaunchOperationAccessPolicy, MapOperationRegistry } from "../operation-registry.js";

const bot = { name: "fr-bot[bot]", email: "42+fr-bot[bot]@users.noreply.github.com" };
const app: ActingIdentity = {
  kind: "app",
  app: {
    login: bot.name,
    installationToken: async () => "unused",
    evict: () => undefined,
    botUserId: async () => 42,
    commitIdentity: async () => bot,
    coAuthor: () => ({ name: "Owner", email: "owner@example.com" }),
  },
};

let repo: string;
let acting: ActingIdentity;
let launchHead: string;
let signedPusher: SignedPusher;
let emptyGlobalConfig: string;

// Variables that make git ignore `-C` and `cwd`; an inherited one would send commits to another repository.
const gitLocationVariables = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_PREFIX",
  "GIT_CEILING_DIRECTORIES",
  "GIT_DISCOVERY_ACROSS_FILESYSTEM",
];
const headOf = (cwd: string): string => execFileSync("git", ["rev-parse", "-q", "--verify", "HEAD"], { cwd, encoding: "utf8" }).trim();

const git = (...args: string[]): string => {
  if (!repo.startsWith(realpathSync(tmpdir()))) throw new Error("test repository is not a temporary directory");
  return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
};
const attribution = (): Promise<CommitAttribution> => new ActingCommitAttribution({ getIdentity: () => acting }).resolve();
const run = async (args: string[]): Promise<void> => {
  const executor = new NodeGitExecutor({ cwd: repo });
  const registry = new MapOperationRegistry({
    operations: new DefaultGitConfigOperations({
      cwd: repo,
      configStore: new ConfigStore({ cwd: repo, home: repo, env: { FLIGHT_RULES_HOST: "codex" } }),
      git: executor,
      configPolicy: { scopes: [...configScopes], roots: [repo] },
      getCommitAttribution: attribution,
      getSignedPusher: () => (acting.kind === "app" ? signedPusher : undefined),
    }).operations(),
    policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "write", "network", "process"] }),
  });
  await createGitCommand(registry, () => executor, undefined, attribution, () => acting).parseAsync(args, { from: "user" });
};
const commitArgs = ["commit", "--type", "feat", "--scope", "x", "--description", "change", "--file", "f.txt"];
const who = (): string => git("log", "-1", "--format=%an <%ae> | %cn <%ce>");
const botWho = `${bot.name} <${bot.email}> | ${bot.name} <${bot.email}>`;
const edit = (content: string): void => writeFileSync(join(repo, "f.txt"), content);

beforeEach(() => {
  for (const name of gitLocationVariables) vi.stubEnv(name, undefined);
  emptyGlobalConfig = join(mkdtempSync(join(tmpdir(), "fr-empty-gitconfig-")), "gitconfig");
  writeFileSync(emptyGlobalConfig, "");
  vi.stubEnv("GIT_CONFIG_GLOBAL", emptyGlobalConfig);
  launchHead = headOf(process.cwd());
  repo = realpathSync(mkdtempSync(join(tmpdir(), "fr-bot-commit-")));
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Owner Name");
  git("config", "user.email", "owner-config@example.com");
  git("config", "commit.gpgsign", "false");
  edit("0\n");
  git("add", "f.txt");
  git("commit", "-q", "-m", "initial");
  acting = app;
  signedPusher = {
    push: vi.fn().mockResolvedValue({ branch: "main", remote: "origin", setUpstream: true, head: "b".repeat(40), commits: [{ local: "a".repeat(40), remote: "b".repeat(40) }] }),
  };
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
});

afterEach(() => {
  const launchHeadAfter = headOf(process.cwd());
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(repo, { recursive: true, force: true });
  rmSync(dirname(emptyGlobalConfig), { recursive: true, force: true });
  expect(launchHeadAfter).toBe(launchHead);
});

describe("commits made as the app", () => {
  it("author and commit as the bot with the co-author before Flight-Rules-Version", async () => {
    edit("1\n");
    await run([...commitArgs, "--footer", "Refs: 1"]);
    expect(who()).toBe(botWho);
    const trailers = git("log", "-1", "--format=%B").split("\n").filter((line) => /^[A-Za-z-]+: /.test(line));
    expect(trailers.slice(0, 2)).toEqual(["Refs: 1", "Co-authored-by: Owner <owner@example.com>"]);
    expect(trailers[2]).toMatch(/^Flight-Rules-Version: /);
  });

  it("takes the bot identity on --amend and on a forced --amend", async () => {
    edit("1\n");
    await run(commitArgs);
    git("commit", "-q", "--amend", "--no-edit", "--reset-author");
    expect(who()).not.toBe(botWho);
    edit("2\n");
    await run(["commit", "--amend", "--file", "f.txt"]);
    expect(who()).toBe(botWho);
    git("commit", "-q", "--amend", "--no-edit", "--reset-author");
    edit("3\n");
    await run([...commitArgs, "--amend", "--force", "--co-author", "Pair <pair@example.com>"]);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B")).toContain("Co-authored-by: Pair <pair@example.com>");
  });

  it("adds explicit co-authors once per email, ignoring case, and drops Claude", async () => {
    edit("1\n");
    await run([
      ...commitArgs,
      "--co-author", "Pair <pair@example.com>",
      "--co-author", "Again <PAIR@example.com>",
      "--co-author", "Owner Again <OWNER@example.com>",
      "--co-author", "Claude <noreply@anthropic.com>",
    ]);
    const body = git("log", "-1", "--format=%B");
    expect(body.match(/^Co-authored-by: /gm)).toHaveLength(2);
    expect(body).toContain("Co-authored-by: Pair <pair@example.com>");
    expect(body).not.toContain("Claude");
  });

  it("refuses a malformed --co-author before committing", async () => {
    edit("1\n");
    const before = git("rev-parse", "HEAD");
    await expect(run([...commitArgs, "--co-author", "not an email"])).rejects.toThrow();
    expect(git("rev-parse", "HEAD")).toBe(before);
  });

  it("gives merge commits and merge --continue the identity and trailer, and leaves fast-forwards alone", async () => {
    git("checkout", "-q", "-b", "topic");
    writeFileSync(join(repo, "t.txt"), "t\n");
    git("add", "t.txt");
    git("commit", "-q", "-m", "topic");
    git("checkout", "-q", "main");
    edit("main\n");
    git("commit", "-q", "-am", "main");
    await run(["merge", "topic"]);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B")).toContain("Co-authored-by: Owner <owner@example.com>");

    git("checkout", "-q", "-b", "ahead", "main");
    writeFileSync(join(repo, "a.txt"), "a\n");
    git("add", "a.txt");
    git("commit", "-q", "-m", "ahead");
    git("checkout", "-q", "main");
    const ownerHead = git("rev-parse", "ahead");
    await run(["merge", "ahead"]);
    expect(git("rev-parse", "HEAD")).toBe(ownerHead);
    expect(git("log", "-1", "--format=%an")).toBe("Owner Name");

    git("checkout", "-q", "-b", "c1", "main");
    edit("c1\n");
    git("commit", "-q", "-am", "c1");
    git("checkout", "-q", "main");
    edit("c2\n");
    git("commit", "-q", "-am", "c2");
    await expect(run(["merge", "c1"])).rejects.toThrow();
    edit("resolved\n");
    git("add", "f.txt");
    await run(["merge", "--continue"]);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B")).toContain("Co-authored-by: Owner <owner@example.com>");
  });

  it("never amends a fast-forward onto a merge commit someone else made", async () => {
    git("checkout", "-q", "-b", "feat");
    writeFileSync(join(repo, "a.txt"), "a\n");
    git("add", "a.txt");
    git("commit", "-q", "-m", "feat work");
    git("checkout", "-q", "-b", "side", "main");
    writeFileSync(join(repo, "b.txt"), "b\n");
    git("add", "b.txt");
    git("commit", "-q", "-m", "side work");
    git("checkout", "-q", "feat");
    git("merge", "-q", "--no-ff", "-m", "upstream merge", "side");
    const tip = git("rev-parse", "HEAD");
    const tipCommitter = git("log", "-1", "--format=%cn <%ce>");
    git("checkout", "-q", "main");
    vi.mocked(process.stdout.write).mockClear();

    await run(["merge", "feat"]);

    expect(git("rev-parse", "HEAD")).toBe(tip);
    expect(git("log", "-1", "--format=%cn <%ce>")).toBe(tipCommitter);
    expect(git("log", "-1", "--format=%B")).toBe("upstream merge");
    const output = JSON.parse(String(vi.mocked(process.stdout.write).mock.calls.at(-1)?.[0])) as { fastForward: boolean };
    expect(output.fastForward).toBe(true);
  });

  const makeDescendant = (): void => {
    git("checkout", "-q", "-b", "ahead");
    writeFileSync(join(repo, "a.txt"), "a\n");
    git("add", "a.txt");
    git("commit", "-q", "-m", "ahead");
    git("checkout", "-q", "main");
  };

  it("attributes a merge commit that merge.ff=false forces onto a descendant ref", async () => {
    git("config", "merge.ff", "false");
    makeDescendant();
    vi.mocked(process.stdout.write).mockClear();
    await run(["merge", "ahead"]);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B")).toMatch(/Co-authored-by: Owner <owner@example.com>\n*$/);
    expect(git("rev-list", "--parents", "-n", "1", "HEAD").split(" ")).toHaveLength(3);
    const output = JSON.parse(String(vi.mocked(process.stdout.write).mock.calls.at(-1)?.[0])) as { fastForward: boolean };
    expect(output.fastForward).toBe(false);
  });

  it("attributes a merge commit that branch mergeOptions --no-ff forces onto a descendant ref", async () => {
    git("config", "branch.main.mergeOptions", "--no-ff");
    makeDescendant();
    vi.mocked(process.stdout.write).mockClear();
    await run(["merge", "ahead"]);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B")).toMatch(/Co-authored-by: Owner <owner@example.com>\n*$/);
    const output = JSON.parse(String(vi.mocked(process.stdout.write).mock.calls.at(-1)?.[0])) as { fastForward: boolean };
    expect(output.fastForward).toBe(false);
  });

  it("keeps the git-config identity and adds no co-author for a forced merge commit under --as me", async () => {
    git("config", "merge.ff", "false");
    makeDescendant();
    acting = { kind: "owner" };
    await run(["merge", "ahead"]);
    expect(who()).toBe("Owner Name <owner-config@example.com> | Owner Name <owner-config@example.com>");
    expect(git("log", "-1", "--format=%B")).not.toContain("Co-authored-by");
  });

  it("refuses a malformed co-author on merge and merge --continue", async () => {
    const executor = new NodeGitExecutor({ cwd: repo });
    git("checkout", "-q", "-b", "side");
    writeFileSync(join(repo, "s.txt"), "s\n");
    git("add", "s.txt");
    git("commit", "-q", "-m", "side work");
    git("checkout", "-q", "main");
    writeFileSync(join(repo, "m.txt"), "m\n");
    git("add", "m.txt");
    git("commit", "-q", "-m", "main work");
    const before = git("rev-parse", "HEAD");
    await expect(executor.merge("side", async () => ({ identity: bot, coAuthor: "not an email" }))).rejects.toThrow();
    await expect(executor.continueMerge({ identity: bot, coAuthor: "<>" })).rejects.toThrow();
    expect(git("rev-parse", "HEAD")).toBe(before);
  });

  it("looks the bot up for a true merge but never for a fast-forward or an up-to-date merge", async () => {
    const commitIdentity = vi.fn(async () => bot);
    acting = { kind: "app", app: { ...app.app, commitIdentity } };
    git("checkout", "-q", "-b", "ahead");
    writeFileSync(join(repo, "a.txt"), "a\n");
    git("add", "a.txt");
    git("commit", "-q", "-m", "ahead");
    git("checkout", "-q", "main");

    await run(["merge", "ahead"]);
    expect(commitIdentity).not.toHaveBeenCalled();
    await run(["merge", "ahead"]);
    expect(commitIdentity).not.toHaveBeenCalled();

    git("checkout", "-q", "-b", "side", "HEAD~1");
    writeFileSync(join(repo, "s.txt"), "s\n");
    git("add", "s.txt");
    git("commit", "-q", "-m", "side work");
    git("checkout", "-q", "main");
    await run(["merge", "side"]);
    expect(commitIdentity).toHaveBeenCalledTimes(1);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B")).toContain("Co-authored-by: Owner <owner@example.com>");
  });

  it("makes a merge commit as the app where no user identity is configured", async () => {
    git("checkout", "-q", "-b", "side");
    writeFileSync(join(repo, "s.txt"), "s\n");
    git("add", "s.txt");
    git("commit", "-q", "-m", "side work");
    git("checkout", "-q", "main");
    edit("main\n");
    git("commit", "-q", "-am", "main work");
    git("config", "--unset", "user.name");
    git("config", "--unset", "user.email");
    git("config", "user.useConfigOnly", "true");
    expect(() => git("var", "GIT_COMMITTER_IDENT")).toThrow();

    await run(["merge", "side"]);

    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B")).toContain("Co-authored-by: Owner <owner@example.com>");
    expect(git("rev-list", "--parents", "-n", "1", "HEAD").split(" ")).toHaveLength(3);
    expect(headOf(process.cwd())).toBe(launchHead);
  });

  it("amends an owner commit without a message into a bot commit that keeps the owner credit once", async () => {
    git("commit", "-q", "--allow-empty", "-m", "owner work");
    expect(who()).not.toBe(botWho);
    edit("1\n");
    await run(["commit", "--amend", "--file", "f.txt"]);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B").match(/^Co-authored-by: Owner <owner@example.com>$/gm)).toHaveLength(1);
    expect(git("log", "-1", "--format=%s")).toBe("owner work");

    edit("2\n");
    await run(["commit", "--amend", "--file", "f.txt"]);
    expect(git("log", "-1", "--format=%B").match(/^Co-authored-by: /gm)).toHaveLength(1);
  });

  it("credits the owner on a forced message-less amend without repeating an existing trailer", async () => {
    edit("1\n");
    git("commit", "-q", "-am", "owner work", "-m", "Co-authored-by: OWNER <Owner@Example.com>");
    await run(["commit", "--amend", "--force"]);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B").match(/^Co-authored-by: /gim)).toHaveLength(1);

    git("commit", "-q", "--amend", "-m", "plain work");
    await run(["commit", "--amend", "--force"]);
    expect(git("log", "-1", "--format=%B")).toContain("Co-authored-by: Owner <owner@example.com>");
  });

  it("makes raw cherry-pick and revert commits as the bot but leaves their messages alone", async () => {
    git("checkout", "-q", "-b", "topic");
    writeFileSync(join(repo, "t.txt"), "t\n");
    git("add", "t.txt");
    git("commit", "-q", "-m", "topic work");
    git("checkout", "-q", "main");

    await run(["raw", "--reason", "r", "--", "-C", repo, "cherry-pick", "topic"]);
    expect(git("log", "-1", "--format=%cn <%ce>")).toBe(`${bot.name} <${bot.email}>`);
    expect(git("log", "-1", "--format=%B")).toBe("topic work");

    await run(["raw", "--reason", "r", "--", "-C", repo, "revert", "--no-edit", "HEAD"]);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B")).not.toContain("Flight-Rules-Raw");
  });

  it("looks the bot up for a raw commit but never for a raw command that commits nothing", async () => {
    const commitIdentity = vi.fn(async () => bot);
    acting = { kind: "app", app: { ...app.app, commitIdentity } };
    await run(["raw", "--reason", "r", "--", "-C", repo, "status", "-s"]);
    expect(commitIdentity).not.toHaveBeenCalled();

    await run(["raw", "--reason", "r", "--", "-C", repo, "commit", "-q", "--allow-empty", "-m", "raw work"]);
    expect(commitIdentity).toHaveBeenCalledTimes(1);
    expect(who()).toBe(botWho);
  });

  it("gives a raw commit the identity and the co-author trailer", async () => {
    await run(["raw", "--reason", "r", "--", "-C", repo, "commit", "-q", "--allow-empty", "-m", "raw work"]);
    expect(who()).toBe(botWho);
    expect(git("log", "-1", "--format=%B")).toBe(
      "raw work\n\nFlight-Rules-Raw: r\nCo-authored-by: Owner <owner@example.com>",
    );
  });
});

describe("commits made as the owner", () => {
  beforeEach(() => {
    acting = { kind: "owner" };
  });

  it("use git config and no configured co-author, but keep explicit co-authors", async () => {
    edit("1\n");
    await run([...commitArgs, "--co-author", "Pair <pair@example.com>"]);
    expect(who()).toBe("Owner Name <owner-config@example.com> | Owner Name <owner-config@example.com>");
    const body = git("log", "-1", "--format=%B");
    expect(body).toContain("Co-authored-by: Pair <pair@example.com>");
    expect(body).not.toContain("owner@example.com");
  });

  it("amends without a message and adds no owner credit under --as me", async () => {
    git("commit", "-q", "--allow-empty", "-m", "owner work");
    edit("1\n");
    await run(["commit", "--amend", "--file", "f.txt"]);
    expect(git("log", "-1", "--format=%an")).toBe("Owner Name");
    expect(git("log", "-1", "--format=%B")).not.toContain("Co-authored-by");
  });

  it("run raw commits without the identity or the co-author", async () => {
    await run(["raw", "--reason", "r", "--", "-C", repo, "commit", "-q", "--allow-empty", "-m", "raw work"]);
    expect(git("log", "-1", "--format=%an")).toBe("Owner Name");
    expect(git("log", "-1", "--format=%B")).not.toContain("Co-authored-by");
  });
});

describe("push", () => {
  const printed = (): unknown => JSON.parse(String(vi.mocked(process.stdout.write).mock.calls.at(-1)?.[0]));

  it("goes through the signed pusher as the app and prints its head and commit map", async () => {
    const plainPush = vi.spyOn(NodeGitExecutor.prototype, "push");

    await run(["push"]);

    expect(signedPusher.push).toHaveBeenCalledWith({ branch: "main", remote: "origin", setUpstream: true });
    expect(plainPush).not.toHaveBeenCalled();
    expect(printed()).toEqual({
      branch: "main",
      remote: "origin",
      setUpstream: true,
      head: "b".repeat(40),
      commits: [{ local: "a".repeat(40), remote: "b".repeat(40) }],
    });
  });

  it("refuses --force as the app and points at --as me", async () => {
    const plainPush = vi.spyOn(NodeGitExecutor.prototype, "push");

    const failure = await run(["push", "--force"]).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SignedPushForceRefusedError);
    expect((failure as Error).message).toContain("flight-rules --as me git push --force");
    expect(plainPush).not.toHaveBeenCalled();
    expect(signedPusher.push).not.toHaveBeenCalled();
  });

  describe("as the owner", () => {
    beforeEach(() => {
      acting = { kind: "owner" };
      const remote = join(dirname(emptyGlobalConfig), "remote.git");
      execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
      git("remote", "add", "origin", remote);
    });

    it("runs git push and reports the local head with no recreated commits", async () => {
      await run(["push"]);

      expect(signedPusher.push).not.toHaveBeenCalled();
      expect(printed()).toEqual({ branch: "main", remote: "origin", setUpstream: true, head: git("rev-parse", "HEAD"), commits: [] });
      expect(git("rev-parse", "main@{upstream}")).toBe(git("rev-parse", "HEAD"));
    });

    it("still force-pushes", async () => {
      await run(["push"]);
      edit("2\n");
      git("commit", "-q", "-a", "--amend", "-m", "rewritten");

      await run(["push", "--force"]);

      expect(git("--git-dir", join(dirname(emptyGlobalConfig), "remote.git"), "rev-parse", "main")).toBe(git("rev-parse", "HEAD"));
      expect(printed()).toEqual({ branch: "main", remote: "origin", setUpstream: true, head: git("rev-parse", "HEAD"), commits: [] });
    });
  });
});
