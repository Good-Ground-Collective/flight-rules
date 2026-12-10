import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { GitExecutor } from "../../../git-executor/git-executor.js";
import { createGitCommand } from "../command.js";
import { createGitCommandRegistry } from "../../../../operations/__tests__/git-command-registry.js";

const makeMockExecutor = (): GitExecutor => ({
  stage: vi.fn().mockResolvedValue(undefined),
  commit: vi.fn().mockResolvedValue(undefined),
  getHeadMessage: vi.fn().mockResolvedValue("feat(cli): previous\n\nFlight-Rules-Version: 1.0.0"),
  amendSafety: vi.fn().mockResolvedValue(undefined),
  getCommitSha: vi.fn().mockResolvedValue("abc123"),
  checkout: vi.fn().mockResolvedValue("feat/25-sample"),
  startBranch: vi.fn().mockResolvedValue({ branch: "feat/25-sample", renamedFrom: null }),
  getCurrentBranch: vi.fn().mockResolvedValue("feat/25-sample"),
  push: vi.fn().mockResolvedValue(undefined),
  merge: vi.fn().mockResolvedValue({ fastForward: false, upToDate: false }),
  continueMerge: vi.fn().mockResolvedValue(undefined),
  fetch: vi.fn().mockResolvedValue(undefined),
  worktreeAdd: vi.fn().mockResolvedValue(undefined),
  worktreeCheckout: vi.fn().mockResolvedValue(undefined),
  worktreeRemove: vi.fn().mockResolvedValue(undefined),
  worktreePrune: vi.fn().mockResolvedValue(undefined),
  worktreeList: vi.fn().mockResolvedValue([]),
  isClean: vi.fn().mockResolvedValue(true),
  unpushedCommits: vi.fn().mockResolvedValue(0),
  changedPaths: vi.fn().mockResolvedValue([]),
  isIgnored: vi.fn().mockResolvedValue(false),
  abandonBranch: vi.fn().mockResolvedValue(undefined),
});

const run = async (executor: GitExecutor, args: string[]): Promise<string> => {
  const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await createGitCommand(createGitCommandRegistry(executor), () => executor).parseAsync(args, { from: "user" });
  output.mockRestore();
  const [spec] = vi.mocked(executor.commit).mock.calls[0] ?? [];
  return spec?.message ?? "";
};

const base = [
  "commit",
  "--file",
  "src/foo.ts",
  "--type",
  "feat",
  "--scope",
  "KAN-1",
  "--description",
  "add thing",
];

describe("git commit --body-file", () => {
  let dir: string;

  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("AI_AGENT", "");
    dir = mkdtempSync(join(tmpdir(), "fr-commit-body-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("puts a multi-paragraph markdown body between the subject and the trailers", async () => {
    const body =
      "## Why\n\nThe old path dropped data.\n\n- first point\n- second point\n\n```ts\nconst x = 1\n```\n";
    const bodyFile = join(dir, "body.md");
    writeFileSync(bodyFile, body);

    const message = await run(makeMockExecutor(), [
      ...base,
      "--body-file",
      bodyFile,
      "--footer",
      "Refs: KAN-1",
    ]);

    expect(message).toMatch(
      /^feat\(KAN-1\): add thing\n\n## Why\n\nThe old path dropped data\.\n\n- first point\n- second point\n\n```ts\nconst x = 1\n```\n\nRefs: KAN-1\nFlight-Rules-Version: /,
    );
  });

  it("prefers --body-file over --body", async () => {
    const bodyFile = join(dir, "body.md");
    writeFileSync(bodyFile, "from the file");

    const message = await run(makeMockExecutor(), [
      ...base,
      "--body",
      "inline",
      "--body-file",
      bodyFile,
    ]);

    expect(message).toContain("\n\nfrom the file\n\n");
    expect(message).not.toContain("inline");
  });

  it("fails before staging when the body file does not exist", async () => {
    const executor = makeMockExecutor();
    await expect(
      createGitCommand(createGitCommandRegistry(executor), () => executor).parseAsync(
        [...base, "--body-file", join(dir, "missing.md")],
        { from: "user" },
      ),
    ).rejects.toThrow(/ENOENT/);
    expect(vi.mocked(executor.stage)).not.toHaveBeenCalled();
  });
});
