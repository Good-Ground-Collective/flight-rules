import { mkdtemp, symlink, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PullRequestHost } from "../../pr/pull-request-host/pull-request-host.js";
import { MergePolicySchema } from "../../pr/merge-policy/merge-policy.schema.js";
import { CommanderPrCommand } from "../../pr/commands/pr/command.js";
import { DefaultPrOperations } from "../pr-operations.js";
import {
  LaunchOperationAccessPolicy,
  MapOperationRegistry,
  OperationInputError,
} from "../operation-registry.js";

const roots: string[] = [];
const makeRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "flight-rules-pr-ops-"));
  roots.push(root);
  await writeFile(join(root, "capture.png"), "fixture");
  return root;
};
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const hostFixture = (): PullRequestHost => ({
  createPullRequest: vi.fn().mockResolvedValue({ number: 12, url: "https://github.com/o/r/pull/12" }),
  commentOnPullRequest: vi.fn().mockResolvedValue({ url: "https://github.com/o/r/pull/12#issuecomment-2" }),
  editPullRequest: vi.fn().mockResolvedValue({ number: 12, url: "https://github.com/o/r/pull/12" }),
  listOpenPullRequestsForTickets: vi.fn().mockResolvedValue([
    { ticket: "KAN-31", number: 12, url: "https://github.com/o/r/pull/12", headRefName: "feat/KAN-31-x", baseRefName: "main", title: "feat(KAN-31): x" },
  ]),
  defaultBranch: vi.fn().mockResolvedValue("main"),
  pullRequestSignalsForTickets: vi.fn().mockResolvedValue([]),
  pullRequestSignals: vi.fn(),
  mergePullRequest: vi.fn(),
  requestReviewers: vi.fn().mockResolvedValue({ number: 12, requested: ["alice"], failed: [{ login: "bob", error: "not found" }] }),
  listReviewThreads: vi.fn(),
  replyToReviewThread: vi.fn(),
  resolveReviewThread: vi.fn(),
  rerunReview: vi.fn(),
  updateBranch: vi.fn(),
  commits: vi.fn().mockResolvedValue([]),
});

const registryFor = (cwd: string, host: PullRequestHost, allowedEffects: Array<"read" | "write" | "network" | "process"> = ["read", "write", "network", "process"]) =>
  new MapOperationRegistry({
    operations: new DefaultPrOperations({ cwd, getHost: () => host }).operations(),
    policy: new LaunchOperationAccessPolicy({ allowedEffects }),
  });

describe("shared PR operations", () => {
  it("exposes all nine routes and uses the existing host for create, comment, and list", async () => {
    const cwd = await makeRoot();
    const host = hostFixture();
    const registry = registryFor(cwd, host);
    expect(registry.list().map(({ id, cli }) => [id, cli.path])).toEqual([
      ["pr-create", ["pr", "create"]],
      ["pr-comment", ["pr", "comment"]],
      ["pr-edit", ["pr", "edit"]],
      ["pr-list", ["pr", "list"]],
      ["pr-threads", ["pr", "threads"]],
      ["pr-thread-reply", ["pr", "thread-reply"]],
      ["pr-thread-resolve", ["pr", "thread-resolve"]],
      ["pr-request-review", ["pr", "request-review"]],
      ["pr-rerun-review", ["pr", "rerun-review"]],
      ["pr-merge-status", ["pr", "merge-status"]],
      ["pr-update-branch", ["pr", "update-branch"]],
      ["pr-merge", ["pr", "merge"]],
    ]);
    const create = await registry.invoke("pr-create", {
      type: "feat", scope: "KAN-31", description: "add support", why: "Because.", what: ["Added it."],
      base: "main", head: "feat/KAN-31-add-support", attach: ["./capture.png#Screen"],
    });
    expect(create).toEqual({ status: "success", data: { number: 12, url: "https://github.com/o/r/pull/12" } });
    expect(vi.mocked(host.createPullRequest)).toHaveBeenCalledWith(expect.objectContaining({
      type: "feat", scope: "KAN-31", description: "add support", whatWasChanged: ["Added it."],
      whyWasItChanged: "Because.", baseBranch: "main", headBranch: "feat/KAN-31-add-support",
    }), { attach: ["./capture.png#Screen"] });

    const body = "line one\r\n  preserve trailing spaces  \n";
    expect(await registry.invoke("pr-comment", { number: 12, body, attach: [] })).toEqual({
      status: "success", data: { url: "https://github.com/o/r/pull/12#issuecomment-2" },
    });
    expect(vi.mocked(host.commentOnPullRequest)).toHaveBeenCalledWith(12, body, { attach: [] });
    expect(await registry.invoke("pr-list", { ticket: ["KAN-31"] })).toEqual({
      status: "success", data: await host.listOpenPullRequestsForTickets(["KAN-31"]),
    });
  });

  it("reports a partial result naming each unsent attachment while keeping the opened PR and its ticket move", async () => {
    const cwd = await makeRoot();
    const host = hostFixture();
    const unsentAttachments = [{ attachment: "./capture.png#Screen", reason: "not logged in" }];
    vi.mocked(host.createPullRequest).mockResolvedValueOnce({ number: 12, url: "https://github.com/o/r/pull/12", unsentAttachments });
    const ticket = { id: "FRT-9", event: "pr-opened", outcome: "moved", from: "In Progress", moved: ["In Review"], reason: null };
    const advance = vi.fn().mockResolvedValue(ticket);
    const registry = new MapOperationRegistry({
      operations: new DefaultPrOperations({ cwd, getHost: () => host, getAdvancer: () => ({ advance }) }).operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "write", "network", "process"] }),
    });
    const result = await registry.invoke("pr-create", {
      type: "feat", scope: "FRT-9", description: "add support", why: "Because.", what: ["Added it."],
      base: "main", head: "feat/FRT-9-add-support", attach: ["./capture.png#Screen"], ticketId: "FRT-9",
    });
    expect(result).toEqual({
      status: "partial",
      data: { number: 12, url: "https://github.com/o/r/pull/12", unsentAttachments, ticket },
      error: { name: "AttachmentsNotSent", message: "PR opened without 1 attachment(s): ./capture.png#Screen (not logged in)" },
    });
  });

  it("validates PR numbers, reviewers, ticket IDs, and template constraints before the host", async () => {
    const cwd = await makeRoot();
    const host = hostFixture();
    const registry = registryFor(cwd, host);
    for (const [id, input] of [
      ["pr-comment", { number: 0, body: "x" }],
      ["pr-edit", { number: 12 }],
      ["pr-edit", { number: 12, title: "  " }],
      ["pr-request-review", { number: 2, reviewer: [] }],
      ["pr-request-review", { number: -1, reviewer: ["alice"] }],
      ["pr-threads", { number: 0 }],
      ["pr-threads", { number: 1, trustedAuthors: [""] }],
      ["pr-thread-reply", { threadId: "", body: "x" }],
      ["pr-thread-reply", { threadId: "PRRT_1", body: "" }],
      ["pr-thread-reply", { threadId: "PRRT_1" }],
      ["pr-thread-reply", { body: "x" }],
      ["pr-list", { ticket: [""] }],
      ["pr-list", { ticket: [] }],
      ["pr-create", { type: "invalid", scope: "x", description: "x", why: "x", what: ["x"], base: "main", head: "topic" }],
    ] as const) {
      await expect(registry.invoke(id, input)).rejects.toBeInstanceOf(OperationInputError);
    }
    expect(host.createPullRequest).not.toHaveBeenCalled();
    expect(host.commentOnPullRequest).not.toHaveBeenCalled();
    expect(host.listOpenPullRequestsForTickets).not.toHaveBeenCalled();
    expect(host.requestReviewers).not.toHaveBeenCalled();
    expect(host.listReviewThreads).not.toHaveBeenCalled();
    expect(host.replyToReviewThread).not.toHaveBeenCalled();
  });

  it("passes trusted authors to the host and validates the threads result", async () => {
    const host = hostFixture();
    const result = {
      pullRequest: { number: 12, url: "u", title: "t", body: "b", headRefName: "h", headRefOid: "o", baseRefName: "main", authorLogin: "dev" },
      threads: [{
        id: "T1", path: "a.ts", line: null, originalLine: 4, isResolved: false, isOutdated: true,
        commentsTruncated: false, finding: null, markerError: "bad marker",
        comments: [{ id: "C1", url: "u", authorLogin: "bot", authorType: "Bot" as const, body: "x", createdAt: "2026-01-01T00:00:00Z", viewerDidAuthor: false }],
      }],
    };
    vi.mocked(host.listReviewThreads).mockResolvedValue(result);
    const registry = registryFor(await makeRoot(), host, ["read", "network", "process"]);
    expect(await registry.invoke("pr-threads", { number: 12, trustedAuthors: ["bot"] })).toEqual({ status: "success", data: result });
    expect(host.listReviewThreads).toHaveBeenCalledWith(12, { trustedAuthors: ["bot"] });
    await registry.invoke("pr-threads", { number: 12 });
    expect(host.listReviewThreads).toHaveBeenLastCalledWith(12, { trustedAuthors: [] });
  });

  it("replies in a review thread through the host and returns the new comment", async () => {
    const host = hostFixture();
    vi.mocked(host.replyToReviewThread).mockResolvedValue({ id: "PRRC_1", url: "https://github.com/o/r/pull/12#discussion_r1" });
    const registry = registryFor(await makeRoot(), host);
    const body = "line one\r\n  keep spaces  \n";
    expect(await registry.invoke("pr-thread-reply", { threadId: "PRRT_1", body })).toEqual({
      status: "success", data: { id: "PRRC_1", url: "https://github.com/o/r/pull/12#discussion_r1" },
    });
    expect(host.replyToReviewThread).toHaveBeenCalledWith("PRRT_1", body);
    expect(registry.list().find(({ id }) => id === "pr-thread-reply")?.effects).toEqual(["write", "network", "process"]);
    expect(host.resolveReviewThread).not.toHaveBeenCalled();
  });

  describe("pr-thread-resolve", () => {
    const threadsWith = (blocking: boolean, isResolved = false) => ({
      pullRequest: { number: 12, url: "u", title: "t", body: "", headRefName: "h", headRefOid: "a", baseRefName: "main", authorLogin: "coder" },
      threads: [{
        id: "PRRT_1", path: "a.ts", line: 1, originalLine: 1, isResolved, isOutdated: true, commentsTruncated: false, markerError: null,
        finding: { finding: { type: "fix", blocking } } as never,
        comments: (["reviewer", "coder"] as const).map((authorLogin) => ({
          id: authorLogin, url: `https://github.com/o/r/pull/12#${authorLogin}`, authorLogin, authorType: "Bot" as const, body: "x", createdAt: "2026-12-22T00:00:00Z", viewerDidAuthor: authorLogin === "coder",
        })),
      }],
    });
    const invoke = async (threads: ReturnType<typeof threadsWith>, input: object = {}) => {
      const host = hostFixture();
      vi.mocked(host.listReviewThreads).mockResolvedValue(threads);
      const registry = registryFor(await makeRoot(), host);
      return { host, result: await registry.invoke("pr-thread-resolve", { number: 12, threadId: "PRRT_1", trustedAuthors: ["reviewer"], ...input }) };
    };

    it("resolves an answered non-blocking thread", async () => {
      const { host, result } = await invoke(threadsWith(false));
      expect(result).toMatchObject({ status: "success", data: { outcome: "resolved", reason: null } });
      expect(host.listReviewThreads).toHaveBeenCalledWith(12, { trustedAuthors: ["reviewer"] });
      expect(host.resolveReviewThread).toHaveBeenCalledWith("PRRT_1");
    });

    it("leaves a blocking thread open and says why", async () => {
      const { host, result } = await invoke(threadsWith(true));
      expect(result).toMatchObject({ status: "partial", data: { outcome: "refused" }, error: { name: "ThreadResolutionRefused" } });
      expect(host.resolveReviewThread).not.toHaveBeenCalled();
    });

    it("resolves any thread a person asked for", async () => {
      const { host, result } = await invoke(threadsWith(true), { requested: true });
      expect(result).toMatchObject({ status: "success", data: { outcome: "resolved" } });
      expect(host.resolveReviewThread).toHaveBeenCalledWith("PRRT_1");
    });

    it("writes nothing for a resolved thread or one on another pull request", async () => {
      const resolved = await invoke(threadsWith(false, true));
      expect(resolved.result).toMatchObject({ status: "success", data: { outcome: "already-resolved" } });
      expect(resolved.host.resolveReviewThread).not.toHaveBeenCalled();
      const missing = await invoke(threadsWith(false), { threadId: "PRRT_other", requested: true });
      expect(missing.result).toMatchObject({ status: "error", error: { name: "ReviewThreadNotFoundError" } });
      expect(missing.host.resolveReviewThread).not.toHaveBeenCalled();
    });
  });

  it("denies thread replies without the write grant before the host", async () => {
    const host = hostFixture();
    const registry = registryFor(await makeRoot(), host, ["read", "network", "process"]);
    expect(await registry.invoke("pr-thread-reply", { threadId: "PRRT_1", body: "x" })).toMatchObject({
      status: "error", error: { name: "OperationAccessDeniedError" },
    });
    expect(host.replyToReviewThread).not.toHaveBeenCalled();
  });

  it("denies mutations before host calls and rejects missing or symlinked-out attachments", async () => {
    const cwd = await makeRoot();
    const outside = await mkdtemp(join(tmpdir(), "flight-rules-pr-outside-"));
    roots.push(outside);
    await writeFile(join(outside, "secret.png"), "secret");
    await symlink(join(outside, "secret.png"), join(cwd, "linked.png"));
    const host = hostFixture();
    const denied = registryFor(cwd, host, ["read", "network", "process"]);
    expect(await denied.invoke("pr-comment", { number: 12, body: "write" })).toMatchObject({
      status: "error", error: { name: "OperationAccessDeniedError" },
    });
    const allowed = registryFor(cwd, host);
    for (const attach of ["./missing.png#Missing", "./linked.png#Outside"]) {
      expect(await allowed.invoke("pr-comment", { number: 12, body: "write", attach: [attach] })).toMatchObject({
        status: "error", error: { name: "PullRequestAttachmentPathError" },
      });
    }
    expect(host.commentOnPullRequest).not.toHaveBeenCalled();
  });

  it("returns per-reviewer partial outcomes for CLI failure handling without retrying", async () => {
    const cwd = await makeRoot();
    const host = hostFixture();
    const response = await registryFor(cwd, host).invoke("pr-request-review", {
      number: 12, reviewer: ["alice", "bob"],
    });
    expect(response).toEqual({
      status: "partial",
      data: { number: 12, requested: ["alice"], failed: [{ login: "bob", error: "not found" }] },
      error: { name: "ReviewerRequestPartialFailure", message: "reviewer request failed for: bob" },
    });
    expect(host.requestReviewers).toHaveBeenCalledTimes(1);
    expect(host.requestReviewers).toHaveBeenCalledWith(12, ["alice", "bob"]);
  });
});

describe("pr attribution lines", () => {
  const session = "Claude-Session: https://claude.ai/code/session_abc";
  const coAuthored = "Co-Authored-By: Claude <noreply@anthropic.com>";
  const signed = (text: string) => `${text}\n\n${coAuthored}\n${session}`;
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const setUp = async () => {
    const cwd = await makeRoot();
    const host = hostFixture();
    vi.mocked(host.replyToReviewThread).mockResolvedValue({ id: "PRRC_1", url: "https://github.com/o/r/pull/12#discussion_r1" });
    return { cwd, host, registry: registryFor(cwd, host) };
  };

  it("removes them from the description, why, what and OTS text of pr-create", async () => {
    const { host, registry } = await setUp();
    await registry.invoke("pr-create", {
      type: "feat", scope: "x", description: signed("add it"), why: signed("Because."), what: [signed("Added it.")], ots: signed("- check it"),
      base: "main", head: "feat/x",
    });
    expect(host.createPullRequest).toHaveBeenCalledWith(expect.objectContaining({
      description: "add it", whyWasItChanged: "Because.", whatWasChanged: ["Added it."], otsMaterials: "- check it",
    }), { attach: [] });
  });

  it("removes them from the title and body of pr-edit", async () => {
    const { host, registry } = await setUp();
    await registry.invoke("pr-edit", { number: 12, title: signed("feat(x): add it"), body: signed("Body.") });
    expect(host.editPullRequest).toHaveBeenCalledWith(12, { title: "feat(x): add it", body: "Body." });
  });

  it("removes them from a pr-comment body", async () => {
    const { host, registry } = await setUp();
    await registry.invoke("pr-comment", { number: 12, body: signed("Done.") });
    expect(host.commentOnPullRequest).toHaveBeenCalledWith(12, "Done.", { attach: [] });
  });

  it("removes them from a pr-thread-reply body", async () => {
    const { host, registry } = await setUp();
    await registry.invoke("pr-thread-reply", { threadId: "PRRT_1", body: signed("Fixed.") });
    expect(host.replyToReviewThread).toHaveBeenCalledWith("PRRT_1", "Fixed.");
  });

  it("removes them from a body file given on the command line", async () => {
    const { cwd, host, registry } = await setUp();
    await writeFile(join(cwd, "body.md"), `${signed("Done.")}\n`);
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await new CommanderPrCommand({ registry }).create().parseAsync(["comment", "12", "--body-file", join(cwd, "body.md")], { from: "user" });
    expect(host.commentOnPullRequest).toHaveBeenCalledWith(12, "Done.\n", { attach: [] });
  });

  const expectNothingPosted = (host: PullRequestHost) => {
    expect(host.createPullRequest).not.toHaveBeenCalled();
    expect(host.commentOnPullRequest).not.toHaveBeenCalled();
    expect(host.editPullRequest).not.toHaveBeenCalled();
    expect(host.replyToReviewThread).not.toHaveBeenCalled();
  };

  it.each([
    ["pr-comment", { number: 12, body: `${coAuthored}\n${session}\n` }],
    ["pr-thread-reply", { threadId: "PRRT_1", body: session }],
    ["pr-thread-reply", { threadId: "PRRT_1", body: `\n${coAuthored}\n` }],
    ["pr-edit", { number: 12, body: session }],
    ["pr-edit", { number: 12, title: session }],
    ["pr-create", { type: "feat", scope: "x", description: "add it", why: session, what: ["Added it."], base: "main", head: "feat/x" }],
  ])("rejects %s holding only attribution and posts nothing: %j", async (id, input) => {
    const { host, registry } = await setUp();
    await expect(registry.invoke(id, input)).rejects.toThrow("no text is left once attribution lines are removed");
    expectNothingPosted(host);
  });

  const createFields = { type: "feat", scope: "x", description: "add it", why: "Because.", what: ["Added it."], base: "main", head: "feat/x" };

  it.each([
    ["pr-comment", { number: 12, body: "" }],
    ["pr-comment", { number: 12, body: " \n\t" }],
    ["pr-thread-reply", { threadId: "PRRT_1", body: " \n " }],
    ["pr-edit", { number: 12, body: "  " }],
    ["pr-edit", { number: 12, title: "  " }],
    ["pr-create", { ...createFields, description: " " }],
    ["pr-create", { ...createFields, why: " \n" }],
    ["pr-create", { ...createFields, what: ["  "] }],
    ["pr-create", { ...createFields, ots: "\n" }],
  ])("rejects blank text in %s as blank and posts nothing: %j", async (id, input) => {
    const { host, registry } = await setUp();
    const rejection = expect(registry.invoke(id, input)).rejects;
    await rejection.toThrow("the text is blank");
    await rejection.not.toThrow("attribution");
    expectNothingPosted(host);
  });

  it("posts a comment's attachments when attribution was its only text", async () => {
    const { host, registry } = await setUp();
    await registry.invoke("pr-comment", { number: 12, body: session, attach: ["./capture.png#Screen"] });
    expect(host.commentOnPullRequest).toHaveBeenCalledWith(12, "", { attach: ["./capture.png#Screen"] });
  });
});

const readySignals = {
  number: 12, url: "https://github.com/o/r/pull/12", title: "t", state: "open" as const, isDraft: false,
  headSha: "abc123", headRefName: "feat/x", baseRefName: "main", labels: [],
  mergeable: "MERGEABLE" as const, mergeStateStatus: "CLEAN" as const,
  checks: [{ name: "ci", status: "completed", conclusion: "success" }], checksTruncated: false,
  unresolvedThreads: 0, outdatedThreads: 0, reviewerVerdict: { sha: "abc123", outcome: "APPROVED" as const }, reviewerUsageLimit: null,
};

const mergeRegistry = async (policy: Record<string, unknown>, signals: Record<string, unknown> = readySignals, warning: string | null = null, origin: string | null = "github.com/o/r", coAuthor?: { name: string; email: string }) => {
  const cwd = await makeRoot();
  const host = hostFixture();
  vi.mocked(host.pullRequestSignals).mockResolvedValue(signals as never);
  vi.mocked(host.mergePullRequest).mockResolvedValue("merged");
  const read = vi.fn().mockResolvedValue({ policy: MergePolicySchema.parse(policy), warning });
  const registry = new MapOperationRegistry({
    operations: new DefaultPrOperations({ cwd, getHost: () => host, getMergeCoAuthor: () => coAuthor, getMergePolicySource: () => ({ read, originRepository: async () => origin }) }).operations(),
    policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "write", "network", "process"] }),
  });
  return { host, read, registry };
};

describe("pr rerun-review", () => {
  it("re-runs the reviewer run using the reviewer login from the merge policy", async () => {
    const { host, registry } = await mergeRegistry({ v: 1, mode: "when-ready", reviewer: "example-review-bot[bot]" });
    const rerun = { number: 12, headSha: "abc123", runId: 5, checkName: "review", attempt: 2 };
    vi.mocked(host.rerunReview).mockResolvedValue(rerun);
    expect(await registry.invoke("pr-rerun-review", { number: 12 })).toEqual({ status: "success", data: rerun });
    expect(host.rerunReview).toHaveBeenCalledWith(12, { reviewer: "example-review-bot[bot]" });
  });

  it("surfaces the host's named failure", async () => {
    const { host, registry } = await mergeRegistry({ v: 1 });
    vi.mocked(host.rerunReview).mockRejectedValue(Object.assign(new Error("no reviewer run"), { name: "ReviewerRunNotFoundError" }));
    expect(await registry.invoke("pr-rerun-review", { number: 12 })).toMatchObject({ status: "error", error: { name: "ReviewerRunNotFoundError" } });
  });
});

describe("pr update-branch", () => {
  it("pins the update to the head it read and reports GitHub's acceptance", async () => {
    const { host, registry } = await mergeRegistry({ v: 1 });
    vi.mocked(host.updateBranch).mockResolvedValue({ status: "accepted", message: "Updating pull request branch." });
    expect(await registry.invoke("pr-update-branch", { number: 12 })).toEqual({
      status: "success",
      data: { number: 12, expectedHeadSha: "abc123", status: "accepted", message: "Updating pull request branch." },
    });
    expect(host.updateBranch).toHaveBeenCalledWith(12, "abc123");
  });

  it("reports a rejection as partial with GitHub's message", async () => {
    const { host, registry } = await mergeRegistry({ v: 1 });
    vi.mocked(host.updateBranch).mockResolvedValue({ status: "rejected", message: "merge conflict" });
    expect(await registry.invoke("pr-update-branch", { number: 12 })).toEqual({
      status: "partial",
      data: { number: 12, expectedHeadSha: "abc123", status: "rejected", message: "merge conflict" },
      error: { name: "UpdateBranchRejected", message: "merge conflict" },
    });
  });

  it("refuses unknown input", async () => {
    const { registry } = await mergeRegistry({ v: 1 });
    await expect(registry.invoke("pr-update-branch", { number: 12, extra: true })).rejects.toBeInstanceOf(OperationInputError);
  });
});

describe("pr merge co-author body", () => {
  const whenReady = { v: 1, mode: "when-ready", reviewer: "example-review-bot[bot]" };
  const coAuthor = { name: "Jo Owner", email: "jo@example.com" };

  it("passes the commit headlines and the co-author line for a squash", async () => {
    const { host, registry } = await mergeRegistry(whenReady, readySignals, null, "github.com/o/r", coAuthor);
    vi.mocked(host.commits).mockResolvedValue([{ headline: "feat: a", body: "" }, { headline: "fix: b", body: "" }]);
    await registry.invoke("pr-merge", { number: 12 });
    expect(host.mergePullRequest).toHaveBeenCalledWith(12, {
      method: "squash",
      expectedHeadOid: "abc123",
      deleteBranch: true,
      body: "* feat: a\n* fix: b\n\nCo-authored-by: Jo Owner <jo@example.com>",
    });
  });

  it("passes a body for the merge method too", async () => {
    const { host, registry } = await mergeRegistry({ ...whenReady, method: "merge" }, readySignals, null, "github.com/o/r", coAuthor);
    vi.mocked(host.commits).mockResolvedValue([{ headline: "feat: a", body: "" }]);
    await registry.invoke("pr-merge", { number: 12 });
    expect(host.mergePullRequest).toHaveBeenCalledWith(12, expect.objectContaining({ method: "merge", body: expect.stringContaining("Co-authored-by: Jo Owner") }));
  });

  describe("carried co-authors", () => {
    const merged = async (bodies: string[]) => {
      const { host, registry } = await mergeRegistry(whenReady, readySignals, null, "github.com/o/r", coAuthor);
      vi.mocked(host.commits).mockResolvedValue([
        { headline: "feat: a", body: bodies[0] ?? "" },
        { headline: "fix: b", body: bodies[1] ?? "" },
      ]);
      await registry.invoke("pr-merge", { number: 12 });
      return vi.mocked(host.mergePullRequest).mock.calls[0]?.[1].body;
    };
    const head = "* feat: a\n* fix: b\n\n";
    const configured = "Co-authored-by: Jo Owner <jo@example.com>";

    it("carries another author's trailer ahead of the configured line", async () => {
      expect(await merged(["Details\n\nCo-authored-by: Other <other@example.com>"])).toBe(`${head}Co-authored-by: Other <other@example.com>\n${configured}`);
    });

    it("keeps the configured line once, last, when a body repeats its email in another case", async () => {
      expect(await merged(["Co-authored-by: Jo <JO@Example.com>\nco-authored-by: Other <other@example.com>"])).toBe(`${head}co-authored-by: Other <other@example.com>\n${configured}`);
    });

    it("carries an email found in two commits once", async () => {
      expect(await merged(["Co-authored-by: Other <other@example.com>", "Co-authored-by: Other Again <OTHER@example.com>"])).toBe(`${head}Co-authored-by: Other <other@example.com>\n${configured}`);
    });

    it("drops Claude and anthropic trailers", async () => {
      expect(await merged(["Co-Authored-By: Claude <noreply@anthropic.com>\nCo-authored-by: Bot <bot@anthropic.com>"])).toBe(`${head}${configured}`);
    });

    it("equals the plain output when no body has trailers", async () => {
      expect(await merged(["", "just prose"])).toBe(`${head}${configured}`);
    });
  });

  it("leaves a rebase without a body", async () => {
    const { host, registry } = await mergeRegistry({ ...whenReady, method: "rebase" }, readySignals, null, "github.com/o/r", coAuthor);
    await registry.invoke("pr-merge", { number: 12 });
    expect(host.commits).not.toHaveBeenCalled();
    expect(host.mergePullRequest).toHaveBeenCalledWith(12, { method: "rebase", expectedHeadOid: "abc123", deleteBranch: true });
  });

  it("leaves the merge as it is when no co-author applies", async () => {
    const { host, registry } = await mergeRegistry(whenReady);
    await registry.invoke("pr-merge", { number: 12 });
    expect(host.commits).not.toHaveBeenCalled();
    expect(host.mergePullRequest).toHaveBeenCalledWith(12, { method: "squash", expectedHeadOid: "abc123", deleteBranch: true });
  });
});

describe("pr merge-status and pr merge", () => {
  const whenReady = { v: 1, mode: "when-ready", reviewer: "example-review-bot[bot]" };

  it("merge-status prints the decision and policy without merging or refreshing", async () => {
    const { host, read, registry } = await mergeRegistry(whenReady);
    const result = await registry.invoke("pr-merge-status", { number: 12 });
    expect(result).toEqual({
      status: "success",
      data: {
        number: 12,
        decision: { status: "ready", headSha: "abc123", method: "squash", deleteBranch: true },
        policy: { mode: "when-ready", method: "squash", reviewer: "example-review-bot[bot]" },
        warning: null,
      },
    });
    expect(read).toHaveBeenCalledWith({ refresh: false });
    expect(host.pullRequestSignals).toHaveBeenCalledWith(12, { reviewer: "example-review-bot[bot]" });
    expect(host.mergePullRequest).not.toHaveBeenCalled();
  });

  it("merge refreshes the policy ref, then merges pinned to the evaluated head", async () => {
    const { host, read, registry } = await mergeRegistry({ ...whenReady, method: "rebase", deleteBranch: false });
    const result = await registry.invoke("pr-merge", { number: 12 });
    expect(result).toMatchObject({ status: "success", data: { number: 12, result: "merged", decision: { status: "ready" } } });
    expect(read).toHaveBeenCalledWith({ refresh: true });
    expect(host.mergePullRequest).toHaveBeenCalledWith(12, { method: "rebase", expectedHeadOid: "abc123", deleteBranch: false });
  });

  it.each([["github.com/x/fork"], ["other.example/o/r"], [null]])("merge is blocked when origin (%s) is not the pull request's repository", async (origin) => {
    const { host, registry } = await mergeRegistry(whenReady, readySignals, null, origin);
    const result = await registry.invoke("pr-merge", { number: 12 });
    expect(result).toMatchObject({
      status: "partial",
      data: { policy: { mode: "never" }, warning: expect.stringContaining("is not the pull request's repository"), result: null },
      error: { name: "MergeBlocked" },
    });
    expect(host.mergePullRequest).not.toHaveBeenCalled();
  });

  it("merge passes the origin pin from a clone of the overridden host repository and fails safe from another", async () => {
    const hostSignals = { ...readySignals, url: "https://github.com/other/repo/pull/12" };
    const fromHostClone = await mergeRegistry(whenReady, hostSignals, null, "github.com/other/repo");
    expect(await fromHostClone.registry.invoke("pr-merge", { number: 12 })).toMatchObject({ status: "success", data: { result: "merged" } });

    const fromOtherClone = await mergeRegistry(whenReady, hostSignals, null, "github.com/o/r");
    expect(await fromOtherClone.registry.invoke("pr-merge", { number: 12 })).toMatchObject({
      status: "partial",
      data: { policy: { mode: "never" } },
      error: { name: "MergeBlocked" },
    });
    expect(fromOtherClone.host.mergePullRequest).not.toHaveBeenCalled();
  });

  it("merge reports queued and auto-merge-enabled outcomes as returned by the host", async () => {
    const { host, registry } = await mergeRegistry(whenReady);
    vi.mocked(host.mergePullRequest).mockResolvedValue("queued");
    expect(await registry.invoke("pr-merge", { number: 12 })).toMatchObject({ status: "success", data: { result: "queued" } });
    vi.mocked(host.mergePullRequest).mockResolvedValue("auto-merge-enabled");
    expect(await registry.invoke("pr-merge", { number: 12 })).toMatchObject({ status: "success", data: { result: "auto-merge-enabled" } });
  });

  it("merge makes no merge call when blocked and names every code in a MergeBlocked error", async () => {
    const { host, registry } = await mergeRegistry(whenReady, { ...readySignals, isDraft: true, unresolvedThreads: 2 });
    const result = await registry.invoke("pr-merge", { number: 12 });
    expect(result).toMatchObject({
      status: "partial",
      data: { number: 12, result: null, decision: { status: "blocked" } },
      error: { name: "MergeBlocked", message: "merge blocked: draft, unresolved-threads" },
    });
    expect(host.mergePullRequest).not.toHaveBeenCalled();
  });

  it("mode never needs no reviewer, blocks with policy-never and carries the policy warning", async () => {
    const { host, registry } = await mergeRegistry({ v: 1 }, { ...readySignals, reviewerVerdict: null }, "policy file is invalid");
    const result = await registry.invoke("pr-merge", { number: 12 });
    expect(result).toMatchObject({
      status: "partial",
      data: { warning: "policy file is invalid", policy: { mode: "never", reviewer: null } },
      error: { name: "MergeBlocked" },
    });
    expect(host.pullRequestSignals).toHaveBeenCalledWith(12, { reviewer: undefined });
    expect(host.mergePullRequest).not.toHaveBeenCalled();
  });

  it("denies pr merge without the write grant before any host call", async () => {
    const cwd = await makeRoot();
    const host = hostFixture();
    const registry = registryFor(cwd, host, ["read", "network", "process"]);
    expect(await registry.invoke("pr-merge", { number: 12 })).toMatchObject({ status: "error", error: { name: "OperationAccessDeniedError" } });
    expect(host.defaultBranch).not.toHaveBeenCalled();
    expect(host.mergePullRequest).not.toHaveBeenCalled();
  });
});

describe("linked ticket moves", () => {
  const advanced = (event: string, outcome = "moved") => ({ id: "FRT-9", event, outcome, from: "In Progress", moved: outcome === "moved" ? ["In Review"] : [], reason: outcome === "failed" ? "refused" : null });

  it("pr create moves the linked ticket to in review and reports it", async () => {
    const cwd = await makeRoot();
    const host = hostFixture();
    const advance = vi.fn().mockResolvedValue(advanced("pr-opened"));
    const registry = new MapOperationRegistry({
      operations: new DefaultPrOperations({ cwd, getHost: () => host, getAdvancer: () => ({ advance }) }).operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "write", "network", "process"] }),
    });
    const result = await registry.invoke("pr-create", {
      type: "feat", scope: "FRT-9", description: "add it", why: "Because.", what: ["Added it."], base: "main", head: "feat/FRT-9-add-it", ticketId: "FRT-9",
    });
    expect(result).toEqual({ status: "success", data: { number: 12, url: "https://github.com/o/r/pull/12", ticket: advanced("pr-opened") } });
    expect(advance).toHaveBeenCalledWith("FRT-9", "pr-opened");
  });

  it("pr create still succeeds with a warning when the ticket cannot move", async () => {
    const cwd = await makeRoot();
    const advance = vi.fn().mockRejectedValue(new Error("tracker down"));
    const registry = new MapOperationRegistry({
      operations: new DefaultPrOperations({ cwd, getHost: () => hostFixture(), getAdvancer: () => ({ advance }) }).operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "write", "network", "process"] }),
    });
    const result = await registry.invoke("pr-create", {
      type: "feat", scope: "FRT-9", description: "add it", why: "Because.", what: ["Added it."], base: "main", head: "feat/FRT-9-add-it", ticketId: "FRT-9",
    });
    expect(result).toMatchObject({
      status: "success",
      data: { number: 12, ticket: { outcome: "failed", reason: "tracker down" }, warning: "PR opened but ticket FRT-9 did not move to in review: tracker down" },
    });
  });

  it("pr create leaves tickets alone without a ticket id", async () => {
    const cwd = await makeRoot();
    const advance = vi.fn();
    const registry = new MapOperationRegistry({
      operations: new DefaultPrOperations({ cwd, getHost: () => hostFixture(), getAdvancer: () => ({ advance }) }).operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "write", "network", "process"] }),
    });
    await registry.invoke("pr-create", { type: "feat", scope: "x", description: "add it", why: "Because.", what: ["Added it."], base: "main", head: "feat/x" });
    expect(advance).not.toHaveBeenCalled();
  });

  it("pr merge moves the linked ticket only when the PR actually merged", async () => {
    const cwd = await makeRoot();
    const host = hostFixture();
    vi.mocked(host.pullRequestSignals).mockResolvedValue(readySignals as never);
    const read = vi.fn().mockResolvedValue({ policy: MergePolicySchema.parse({ v: 1, mode: "when-ready", reviewer: "example-review-bot[bot]" }), warning: null });
    const advance = vi.fn().mockResolvedValue(advanced("merged"));
    const registry = new MapOperationRegistry({
      operations: new DefaultPrOperations({
        cwd,
        getHost: () => host,
        getMergePolicySource: () => ({ read, originRepository: async () => "github.com/o/r" }),
        getAdvancer: () => ({ advance }),
      }).operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "write", "network", "process"] }),
    });

    vi.mocked(host.mergePullRequest).mockResolvedValue("queued");
    expect(await registry.invoke("pr-merge", { number: 12, ticketId: "FRT-9" })).toMatchObject({ status: "success", data: { result: "queued" } });
    expect(advance).not.toHaveBeenCalled();

    vi.mocked(host.mergePullRequest).mockResolvedValue("merged");
    expect(await registry.invoke("pr-merge", { number: 12, ticketId: "FRT-9" })).toMatchObject({
      status: "success",
      data: { result: "merged", ticket: advanced("merged") },
    });
    expect(advance).toHaveBeenCalledWith("FRT-9", "merged");

    advance.mockResolvedValue(advanced("merged", "failed"));
    expect(await registry.invoke("pr-merge", { number: 12, ticketId: "FRT-9" })).toMatchObject({
      status: "success",
      data: { result: "merged", ticket: { outcome: "failed" }, ticketWarning: "PR merged but ticket FRT-9 did not move: refused" },
    });
  });
});
