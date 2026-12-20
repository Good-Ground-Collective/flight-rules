import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubAppIdentity } from "../../../github-app/github-app-identity/github-app-identity.js";
import { GitDataSignedPusher } from "../git-data-signed-pusher.js";
import {
  SignedPushBlobTooLargeError,
  SignedPushForeignAuthorError,
  SignedPushLocalBranchMovedError,
  SignedPushLocalSyncError,
  SignedPushNotFastForwardError,
  SignedPushUnsignedError,
} from "../signed-push-errors.js";
import { FakeGitHubGitData, type FakeGitHubOptions } from "./fake-github-git-data.js";

const github = vi.hoisted(() => ({ current: undefined as undefined | { request: unknown } }));

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn().mockImplementation(function () {
    return { request: github.current?.request };
  }),
}));

const botEmail = "app@users.noreply.github.com";
const token = "ghs_secret_installation_token";

describe("GitDataSignedPusher", () => {
  let root: string;
  let work: string;
  let bare: string;
  let env: NodeJS.ProcessEnv;
  let app: GitHubAppIdentity;

  const git = (args: string[], cwd = work, extraEnv: NodeJS.ProcessEnv = {}): string =>
    execFileSync("git", args, { cwd, env: { ...env, ...extraEnv }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();

  const commitFile = (path: string, content: string | Buffer, message = `change ${path}`, email = botEmail): void => {
    mkdirSync(join(work, path, ".."), { recursive: true });
    writeFileSync(join(work, path), content);
    git(["add", "--all"]);
    git(["-c", `user.email=${email}`, "-c", "user.name=app[bot]", "commit", "-m", message]);
  };

  const fakeGitHub = (options: Partial<FakeGitHubOptions> = {}): FakeGitHubGitData => {
    const fake = new FakeGitHubGitData({ bareDirectory: bare, env, ...options });
    github.current = fake;
    return fake;
  };

  const pusher = () => new GitDataSignedPusher({ cwd: work, env, app });
  const push = () => pusher().push({ branch: "feat/work", remote: "origin", setUpstream: true });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "signed-push-"));
    work = join(root, "work");
    bare = join(root, "remote.git");
    mkdirSync(work);
    env = {
      PATH: process.env["PATH"],
      HOME: root,
      GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
      GIT_CONFIG_NOSYSTEM: "1",
    };
    execFileSync("git", ["init", "--bare", "-b", "main", bare], { env });
    git(["init", "-b", "main"]);
    git(["remote", "add", "origin", "https://github.com/Acme/Proj.git"]);
    git(["config", `url.${bare}.insteadOf`, "https://github.com/Acme/Proj.git"]);
    commitFile("README.md", "base\n", "chore: base");
    git(["push", "origin", "main"]);
    git(["checkout", "-b", "feat/work"]);
    app = {
      login: "app[bot]",
      installationToken: vi.fn().mockResolvedValue(token),
      evict: vi.fn(),
      botUserId: vi.fn(),
      commitIdentity: vi.fn().mockResolvedValue({ name: "app[bot]", email: botEmail }),
      coAuthor: vi.fn(),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    rmSync(root, { recursive: true, force: true });
  });

  it("recreates each commit with the same tree and message and no author, committer or signature", async () => {
    const message = "feat(x): add a\n\nbody line\n\nCo-authored-by: Owner <owner@example.com>\n";
    commitFile("a.txt", "a\n", message);
    commitFile("b.txt", "b\n", "feat(x): add b\n");
    const localCommits = git(["rev-list", "--reverse", "main..HEAD"]).split("\n");
    const localTrees = localCommits.map((sha) => git(["rev-parse", `${sha}^{tree}`]));
    const fake = fakeGitHub();

    const result = await push();

    const created = fake.requests.filter((request) => request.route.endsWith("/git/commits"));
    expect(created).toHaveLength(2);
    for (const request of created) {
      expect(Object.keys(request.params).sort()).toEqual(["message", "parents", "tree"]);
    }
    expect(created.map((request) => request.params["tree"])).toEqual(localTrees);
    expect(created[0]?.params["message"]).toBe(git(["cat-file", "commit", localCommits[0] ?? ""]).split("\n\n").slice(1).join("\n\n") + "\n");
    expect(result.commits.map((commit) => commit.local)).toEqual(localCommits);
    expect(result.head).toBe(result.commits[1]?.remote);
    expect(git(["rev-parse", "refs/heads/feat/work"])).toBe(result.head);
    expect(git(["rev-parse", "feat/work@{upstream}"])).toBe(result.head);
    expect(git(["rev-parse", "HEAD^{tree}"])).toBe(localTrees[1]);
    expect(git(["status", "--porcelain"])).toBe("");
    expect(fake.git(["rev-parse", "refs/heads/feat/work"])).toBe(result.head);
  });

  it("sends requests one at a time with the installation token and moves the ref once without force", async () => {
    commitFile("a.txt", "a\n");
    const fake = fakeGitHub();

    await push();

    expect(app.installationToken).toHaveBeenCalledWith("acme/proj");
    const refCalls = fake.requests.filter((request) => request.route.includes("/git/refs"));
    expect(refCalls).toHaveLength(1);
    expect(refCalls[0]?.route).toBe("POST /repos/{owner}/{repo}/git/refs");
    expect(refCalls[0]?.params).toMatchObject({ ref: "refs/heads/feat/work" });
  });

  it("fast-forwards an existing remote branch with force false", async () => {
    commitFile("a.txt", "a\n");
    fakeGitHub();
    await push();
    commitFile("b.txt", "b\n");
    const fake = fakeGitHub();

    const result = await push();

    const patch = fake.requests.find((request) => request.route.startsWith("PATCH "));
    expect(patch?.route).toBe("PATCH /repos/{owner}/{repo}/git/refs/heads/feat/work");
    expect(patch?.params).toEqual({ sha: result.head, force: false });
    expect(result.commits).toHaveLength(1);
  });

  it("reproduces text, binary, executable, symlink, deletion and nested changes exactly", async () => {
    commitFile("old.txt", "old\n");
    fakeGitHub();
    await push();

    writeFileSync(join(work, "text.txt"), "héllo\r\nworld");
    writeFileSync(join(work, "image.bin"), Buffer.from([0, 255, 1, 2, 0, 128]));
    writeFileSync(join(work, "run.sh"), "#!/bin/sh\n");
    chmodSync(join(work, "run.sh"), 0o755);
    symlinkSync("text.txt", join(work, "link"));
    mkdirSync(join(work, "deep/dir"), { recursive: true });
    writeFileSync(join(work, "deep/dir/file.txt"), "nested\n");
    git(["rm", "-q", "old.txt"]);
    git(["add", "--all"]);
    git(["-c", `user.email=${botEmail}`, "-c", "user.name=app[bot]", "commit", "-m", "feat: mixed"]);
    const localTree = git(["rev-parse", "HEAD^{tree}"]);
    const fake = fakeGitHub();

    const result = await push();

    expect(fake.git(["rev-parse", `${result.head}^{tree}`])).toBe(localTree);
    expect(fake.requests.some((request) => request.route.endsWith("/git/blobs"))).toBe(true);
    const treeRequest = fake.requests.find((request) => request.route.endsWith("/git/trees"));
    const entries = treeRequest?.params["tree"] as Array<{ path: string; mode: string; sha?: string | null }>;
    expect(entries.find((entry) => entry.path === "old.txt")?.sha).toBeNull();
    expect(entries.find((entry) => entry.path === "run.sh")?.mode).toBe("100755");
    expect(entries.find((entry) => entry.path === "link")?.mode).toBe("120000");
  });

  it("reproduces a submodule entry", async () => {
    const submoduleSha = "1".repeat(40);
    git(["update-index", "--add", "--cacheinfo", `160000,${submoduleSha},vendor/lib`]);
    git(["-c", `user.email=${botEmail}`, "-c", "user.name=app[bot]", "commit", "-m", "feat: submodule"]);
    const localTree = git(["rev-parse", "HEAD^{tree}"]);
    const fake = fakeGitHub();

    const result = await push();

    expect(fake.git(["rev-parse", `${result.head}^{tree}`])).toBe(localTree);
    const entries = fake.requests.find((request) => request.route.endsWith("/git/trees"))?.params["tree"] as Array<Record<string, unknown>>;
    expect(entries[0]).toMatchObject({ mode: "160000", type: "commit", sha: submoduleSha });
  });

  it("recreates a merge commit with both parents mapped", async () => {
    git(["checkout", "-b", "side", "main"]);
    commitFile("side.txt", "side\n");
    git(["checkout", "feat/work"]);
    commitFile("a.txt", "a\n");
    git(["-c", `user.email=${botEmail}`, "-c", "user.name=app[bot]", "merge", "--no-ff", "-m", "merge side", "side"]);
    const localTree = git(["rev-parse", "HEAD^{tree}"]);
    const fake = fakeGitHub();

    const result = await push();

    const parents = fake.git(["rev-list", "--parents", "-n", "1", result.head]).split(" ").slice(1);
    expect(parents).toHaveLength(2);
    expect(parents.every((parent) => result.commits.some((commit) => commit.remote === parent))).toBe(true);
    expect(fake.git(["rev-parse", `${result.head}^{tree}`])).toBe(localTree);
    expect(result.commits).toHaveLength(3);
  });

  it("stops before the ref when GitHub leaves a commit unsigned", async () => {
    commitFile("a.txt", "a\n");
    commitFile("b.txt", "b\n");
    const local = git(["rev-list", "--reverse", "main..HEAD"]).split("\n");
    const fake = fakeGitHub({ verified: (number) => number === 1 });
    const before = git(["rev-parse", "HEAD"]);

    const failure = await push().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SignedPushUnsignedError);
    expect((failure as Error).message).toContain(local[1] ?? "");
    expect((failure as Error).message).toContain("unsigned");
    expect(fake.requests.some((request) => request.route.includes("/git/refs"))).toBe(false);
    expect(git(["rev-parse", "HEAD"])).toBe(before);
  });

  it("refuses an unsigned merge commit", async () => {
    git(["checkout", "-b", "side", "main"]);
    commitFile("side.txt", "side\n");
    git(["checkout", "feat/work"]);
    commitFile("a.txt", "a\n");
    git(["-c", `user.email=${botEmail}`, "-c", "user.name=app[bot]", "merge", "--no-ff", "-m", "merge side", "side"]);
    const fake = fakeGitHub({ verified: (number) => number !== 3 });

    await expect(push()).rejects.toBeInstanceOf(SignedPushUnsignedError);
    expect(fake.requests.some((request) => request.route.includes("/git/refs"))).toBe(false);
  });

  it("refuses a commit the bot did not author before creating anything", async () => {
    commitFile("a.txt", "a\n");
    commitFile("b.txt", "b\n", "feat: by owner", "owner@example.com");
    const fake = fakeGitHub();

    const failure = await push().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SignedPushForeignAuthorError);
    expect((failure as Error).message).toContain("flight-rules --as me git push");
    expect(fake.requests.filter((request) => request.route.startsWith("POST ") || request.route.startsWith("PATCH "))).toEqual([]);
  });

  it("refuses a remote branch that is not an ancestor of the local head", async () => {
    commitFile("a.txt", "a\n");
    fakeGitHub();
    await push();
    git(["reset", "--hard", "main"]);
    commitFile("c.txt", "c\n");
    const fake = fakeGitHub();

    await expect(push()).rejects.toBeInstanceOf(SignedPushNotFastForwardError);
    expect(fake.requests.filter((request) => request.route.startsWith("POST ") || request.route.startsWith("PATCH "))).toEqual([]);
  });

  it("recreates only the merge commit when origin main was merged into the branch", async () => {
    commitFile("a.txt", "a\n");
    fakeGitHub();
    await push();
    git(["checkout", "main"]);
    commitFile("upstream.txt", "upstream\n", "feat: by owner", "owner@example.com");
    git(["push", "origin", "main"]);
    const mainHead = git(["rev-parse", "HEAD"]);
    git(["checkout", "feat/work"]);
    git(["-c", `user.email=${botEmail}`, "-c", "user.name=app[bot]", "merge", "--no-ff", "-m", "merge main", "origin/main"]);
    const fake = fakeGitHub();

    const result = await push();

    expect(result.commits).toHaveLength(1);
    const parents = fake.git(["rev-list", "--parents", "-n", "1", result.head]).split(" ").slice(1);
    expect(parents).toHaveLength(2);
    expect(parents).toContain(mainHead);
  });

  it("propagates a failed fetch instead of reporting a non-fast-forward", async () => {
    commitFile("a.txt", "a\n");
    fakeGitHub();
    await push();
    commitFile("b.txt", "b\n");
    git(["config", `url.${join(root, "missing.git")}.insteadOf`, "https://github.com/Acme/Proj.git"]);
    git(["config", "--unset", `url.${bare}.insteadOf`]);
    const fake = fakeGitHub();

    const failure = await push().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(SignedPushNotFastForwardError);
    expect((failure as Error).message).toMatch(/fetch/);
    expect((failure as Error).message).toContain("missing.git");
    expect(fake.requests.map((request) => request.route.split(" ")[0])).toEqual(["GET"]);
    expect(fake.requests[0]?.route).toContain("/git/ref/heads/");
  });

  it("refuses a blob over 50 MB naming the file", async () => {
    commitFile("small.txt", "x\n");
    writeFileSync(join(work, "big.dat"), Buffer.alloc(50 * 1024 * 1024 + 1, 1));
    git(["add", "--all"]);
    git(["-c", `user.email=${botEmail}`, "-c", "user.name=app[bot]", "commit", "-m", "feat: big"]);
    const fake = fakeGitHub();

    const failure = await push().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SignedPushBlobTooLargeError);
    expect((failure as Error).message).toContain("big.dat");
    expect(fake.requests.filter((request) => request.route.startsWith("POST "))).toEqual([]);
  });

  it("reports a 422 on the ref as a non-fast-forward and does not retry", async () => {
    commitFile("a.txt", "a\n");
    const fake = fakeGitHub({ failures: [{ match: "/git/refs", error: Object.assign(new Error("not a fast forward"), { status: 422 }) }] });

    await expect(push()).rejects.toBeInstanceOf(SignedPushNotFastForwardError);
    expect(fake.requests.filter((request) => request.route.includes("/git/refs"))).toHaveLength(1);
  });

  it("waits for retry-after on a 403 and sends the same request again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    commitFile("a.txt", "a\n");
    const throttled = Object.assign(new Error("secondary rate limit"), { status: 403, response: { headers: { "retry-after": "7" } } });
    const fake = fakeGitHub({ failures: [{ match: "/git/trees", error: throttled }] });

    const treeRequests = () => fake.requests.filter((request) => request.route.endsWith("/git/trees"));
    const pending = push();
    while (treeRequests().length === 0) await new Promise((resolve) => setImmediate(resolve));
    await vi.advanceTimersByTimeAsync(6_999);
    expect(fake.requests.filter((request) => request.route.endsWith("/git/trees"))).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;

    expect(fake.requests.filter((request) => request.route.endsWith("/git/trees"))).toHaveLength(2);
    expect(result.commits).toHaveLength(1);
  });

  it("reports other errors with the token redacted", async () => {
    commitFile("a.txt", "a\n");
    fakeGitHub({ failures: [{ match: "/git/trees", error: Object.assign(new Error(`bad credentials ${token}`), { status: 401 }) }] });

    const failure = await push().catch((error: unknown) => error);

    expect((failure as Error).message).toContain("401");
    expect((failure as Error).message).not.toContain(token);
  });

  it("leaves a branch that moved meanwhile alone", async () => {
    commitFile("a.txt", "a\n");
    const fake = fakeGitHub();
    const original = fake.request;
    fake.request = async (route, params) => {
      const response = await original(route, params);
      if (route.endsWith("/git/commits")) commitFile("late.txt", "late\n");
      return response;
    };

    const failure = await push().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SignedPushLocalBranchMovedError);
    expect((failure as Error).message).toMatch(/moved locally/);
    expect((failure as Error).message).toMatch(/git fetch origin feat\/work/);
    expect((failure as Error).message).toMatch(/git update-ref refs\/heads\/feat\/work [0-9a-f]{40}/);
    expect(git(["log", "-1", "--format=%s"])).toBe("change late.txt");
  });

  it("reports a typed error naming the pushed head when the local branch cannot be brought up to date after the push", async () => {
    commitFile("a.txt", "a\n");
    const fake = fakeGitHub();
    const original = fake.request;
    fake.request = async (route, params) => {
      const response = await original(route, params);
      if (route.startsWith("POST ") && route.endsWith("/git/refs")) {
        git(["config", `url.${join(root, "missing.git")}.insteadOf`, "https://github.com/Acme/Proj.git"]);
        git(["config", "--unset", `url.${bare}.insteadOf`]);
      }
      return response;
    };

    const failure = await push().catch((error: unknown) => error);

    const pushedHead = fake.git(["rev-parse", "refs/heads/feat/work"]);
    expect(failure).toBeInstanceOf(SignedPushLocalSyncError);
    expect((failure as Error).message).toContain(pushedHead);
    expect((failure as Error).message).toContain("origin/feat/work");
    expect((failure as Error).message).toContain("git fetch origin feat/work");
    expect((failure as Error).message).toContain(`git reset --hard ${pushedHead}`);
  });
});
