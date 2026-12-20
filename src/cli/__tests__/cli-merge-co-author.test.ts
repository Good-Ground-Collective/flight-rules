import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MergePolicySchema } from "../../pr/merge-policy/merge-policy.schema.js";
import type { ActingIdentity } from "../../github-app/acting-identity.schema.js";
import type { PullRequestHost } from "../../pr/pull-request-host/pull-request-host.js";
import { createFlightRules } from "../../flight-rules/flight-rules.js";
import { buildProgram } from "../cli.js";

vi.mock("../../pr/merge-policy/repository-merge-policy-source.js", () => ({
  RepositoryMergePolicySource: class {
    async read() {
      return { policy: MergePolicySchema.parse({ v: 1, mode: "when-ready", method: "squash", reviewer: "example-review-bot[bot]" }), warning: null };
    }
    async originRepository() {
      return "github.com/o/r";
    }
  },
}));

const signals = {
  number: 12, url: "https://github.com/o/r/pull/12", title: "t", state: "open" as const, isDraft: false,
  headSha: "abc123", headRefName: "feat/x", baseRefName: "main", labels: [],
  mergeable: "MERGEABLE" as const, mergeStateStatus: "CLEAN" as const,
  checks: [{ name: "ci", status: "completed", conclusion: "success" }], checksTruncated: false,
  unresolvedThreads: 0, outdatedThreads: 0, reviewerVerdict: { sha: "abc123", outcome: "APPROVED" as const }, reviewerUsageLimit: null,
};

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "fr-cli-co-author-"));
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const merge = async (identity: ActingIdentity, extra: string[] = []) => {
  const host = {
    defaultBranch: vi.fn().mockResolvedValue("main"),
    pullRequestSignals: vi.fn().mockResolvedValue(signals),
    mergePullRequest: vi.fn().mockResolvedValue("merged"),
    commitHeadlines: vi.fn().mockResolvedValue(["feat: one"]),
    commitBodies: vi.fn().mockResolvedValue([""]),
  } as unknown as PullRequestHost;
  const core = createFlightRules({ cwd: directory, env: { CLAUDE_CONFIG_DIR: join(directory, "none"), FLIGHT_RULES_HOME: directory } });
  vi.spyOn(core, "identity").mockImplementation((actAs) => (actAs === "me" ? { kind: "owner" } : identity));
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const program = buildProgram(
    () => core.tracker(),
    () => core.config(),
    () => host,
    () => core.configPath(),
    core,
  );
  await program.parseAsync([...extra, "pr", "merge", "12"], { from: "user" });
  return host;
};

const appIdentity = (): ActingIdentity => ({
  kind: "app",
  app: { coAuthor: () => ({ name: "Bot Owner", email: "owner@example.com" }) } as never,
});

describe("pr merge co-author wiring", () => {
  it("passes a body ending in the co-author line for an app identity", async () => {
    const host = await merge(appIdentity());
    const body = vi.mocked(host.mergePullRequest).mock.calls[0]?.[1].body;
    expect(body?.split("\n").at(-1)).toBe("Co-authored-by: Bot Owner <owner@example.com>");
  });

  it("passes no body for the owner identity", async () => {
    const host = await merge({ kind: "owner" });
    expect(vi.mocked(host.mergePullRequest).mock.calls[0]?.[1]).not.toHaveProperty("body");
  });

  it("passes no body for an app identity under --as me", async () => {
    const host = await merge(appIdentity(), ["--as", "me"]);
    expect(vi.mocked(host.mergePullRequest).mock.calls[0]?.[1]).not.toHaveProperty("body");
  });
});
