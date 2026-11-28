import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { branchNamer, type BranchSpec } from "../branch-namer/branch-namer.js";
export type { BranchSpec } from "../branch-namer/branch-namer.js";

type ExecFileFn = (
  file: string,
  args: readonly string[],
  options?: { cwd?: string; env?: NodeJS.ProcessEnv },
) => Promise<{ stdout: string; stderr: string }>;

const NodeGitExecutorPropsSchema = z.object({
  cwd: z.string().min(1).optional(),
  env: z.record(z.string(), z.string().optional()).default(() => ({ ...process.env })),
  execFile: z.custom<ExecFileFn>((value) => typeof value === "function").optional(),
});

/** Where a branch started: a new branch, or a disposable worktree branch renamed in place. */
export interface BranchStart {
  branch: string;
  renamedFrom: string | null;
}

export const PushSpecSchema = z.object({
  // A detached HEAD makes `rev-parse --abbrev-ref` yield the literal "HEAD", which would push a ref rather than a branch.
  branch: z
    .string()
    .min(1, "branch is required")
    .refine((branch) => branch !== "HEAD", {
      message: "cannot push from a detached HEAD — check out a branch first",
    }),
  remote: z.string().min(1).default("origin"),
  // Defaults true to match the CLI's `--no-set-upstream`, so a programmatic push tracks the branch too.
  setUpstream: z.boolean().default(true),
});

export type PushSpec = z.input<typeof PushSpecSchema>;

export const CommitSpecSchema = z
  .object({
    message: z.string().min(1).optional(),
    files: z.array(z.string()).default([]),
    all: z.boolean().default(false),
    amend: z.boolean().default(false),
  })
  .refine((spec) => spec.amend || spec.message !== undefined, {
    message: "a commit message is required unless amending",
  })
  .refine((spec) => !(spec.all && spec.files.length > 0), {
    message: "--all cannot be combined with explicit files",
  });

export type CommitSpec = z.input<typeof CommitSpecSchema>;

export interface GitExecutor {
  stage(files: string[]): Promise<void>;
  /**
   * Restricted to `files` when given: anything else in the index is left behind.
   * `all` also commits tracked modifications and deletions; `amend` rewrites
   * HEAD, reusing its message when `message` is omitted. Files are passed with
   * `--only` so the commit takes exactly those paths. The commit uses
   * `--cleanup=whitespace` so a configured `commit.cleanup=strip` cannot eat
   * markdown `#` lines, which git would otherwise also strip from a reused
   * `--no-edit` message.
   */
  commit(spec: CommitSpec): Promise<void>;
  getHeadMessage(): Promise<string>;
  /** Why HEAD must not be amended (missing, a merge, or already on a remote), or `undefined` when it is safe. */
  amendSafety(): Promise<string | undefined>;
  getCommitSha(): Promise<string>;
  checkout(spec: BranchSpec, from?: string): Promise<string>;
  /**
   * Like `checkout`, but in a linked worktree whose current branch is
   * disposable (no upstream, no commits of its own, not the default branch,
   * and at `from` when one is given) it renames that branch instead of
   * stacking a second branch on it.
   */
  startBranch(spec: BranchSpec, from?: string): Promise<BranchStart>;
  getCurrentBranch(): Promise<string>;
  push(spec: PushSpec): Promise<void>;
}

export class NodeGitExecutor implements GitExecutor {
  private readonly execFile: ExecFileFn;
  private readonly cwd: string;
  private readonly env: NodeJS.ProcessEnv;

  constructor(props: z.input<typeof NodeGitExecutorPropsSchema> = {}) {
    const parsed = NodeGitExecutorPropsSchema.parse(props);
    const promisified = promisify(execFile);
    this.cwd = parsed.cwd ?? process.cwd();
    this.env = { ...parsed.env };
    this.execFile =
      parsed.execFile ??
      (async (file, args, options) => {
        const result = await promisified(file, [...args], { ...options, encoding: "utf8" });
        return { stdout: result.stdout, stderr: result.stderr };
      });
  }

  async stage(files: string[]): Promise<void> {
    if (files.length === 0) return;
    await this.run(["add", "--", ...files]);
  }

  async commit(spec: CommitSpec): Promise<void> {
    const { message, files, all, amend } = CommitSpecSchema.parse(spec);
    await this.run([
      "commit",
      "--cleanup=whitespace",
      ...(all ? ["-a"] : []),
      ...(amend ? ["--amend"] : []),
      ...(message === undefined ? ["--no-edit"] : ["-m", message]),
      ...(files.length > 0 ? ["--only", "--", ...files] : []),
    ]);
  }

  async getHeadMessage(): Promise<string> {
    const { stdout } = await this.run(["log", "-1", "--format=%B"]);
    return stdout.trimEnd();
  }

  async amendSafety(): Promise<string | undefined> {
    if (!(await this.succeeds(["rev-parse", "-q", "--verify", "HEAD"])))
      return "cannot amend: there is no commit to amend yet";
    const { stdout: parents } = await this.run(["rev-list", "--parents", "-n1", "HEAD"]);
    if (parents.trim().split(/\s+/).length > 2)
      return "cannot amend a merge commit; pass --force to rewrite it anyway";
    const { stdout: remotes } = await this.run(["branch", "-r", "--contains", "HEAD"]);
    if (remotes.trim() !== "")
      return "cannot amend: HEAD is already on a remote branch; pass --force to rewrite it anyway";
    return undefined;
  }

  async getCommitSha(): Promise<string> {
    const { stdout } = await this.run(["rev-parse", "HEAD"]);
    return stdout.trim();
  }

  async checkout(spec: BranchSpec, from?: string): Promise<string> {
    const branch = branchNamer.name(spec);
    const args = ["checkout", "-b", branch];
    if (from !== undefined) args.push(from);
    await this.run(args);
    return branch;
  }

  async startBranch(spec: BranchSpec, from?: string): Promise<BranchStart> {
    const branch = branchNamer.name(spec);
    const current = await this.getCurrentBranch();
    if (await this.isDisposableWorktreeBranch(current, from)) {
      await this.run(["branch", "-m", branch]);
      return { branch, renamedFrom: current };
    }
    return { branch: await this.checkout(spec, from), renamedFrom: null };
  }

  async getCurrentBranch(): Promise<string> {
    const { stdout } = await this.run(["rev-parse", "--abbrev-ref", "HEAD"]);
    return stdout.trim();
  }

  async push(spec: PushSpec): Promise<void> {
    const parsed = PushSpecSchema.parse(spec);
    const args = ["push"];
    if (parsed.setUpstream) args.push("--set-upstream");
    args.push(parsed.remote, parsed.branch);
    await this.run(args);
  }

  private async isDisposableWorktreeBranch(
    current: string,
    from: string | undefined,
  ): Promise<boolean> {
    if (current === "HEAD") return false;
    const { stdout: dirs } = await this.run([
      "rev-parse",
      "--path-format=absolute",
      "--git-dir",
      "--git-common-dir",
    ]);
    const [gitDir, commonDir] = dirs.trim().split("\n");
    if (gitDir === undefined || gitDir === commonDir) return false;
    if (await this.succeeds(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]))
      return false;
    if (current === (await this.defaultBranch())) return false;
    const { stdout: unique } = await this.run([
      "rev-list",
      "--count",
      "HEAD",
      "--not",
      `--exclude=${current}`,
      "--branches",
      "--remotes",
    ]);
    if (unique.trim() !== "0") return false;
    if (from === undefined) return true;
    const [{ stdout: head }, { stdout: base }] = await Promise.all([
      this.run(["rev-parse", "HEAD"]),
      this.run(["rev-parse", `${from}^{commit}`]),
    ]);
    return head.trim() === base.trim();
  }

  private async defaultBranch(): Promise<string | undefined> {
    try {
      const { stdout } = await this.run(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
      return stdout.trim().replace(/^origin\//, "");
    } catch {
      return undefined;
    }
  }

  private async succeeds(args: readonly string[]): Promise<boolean> {
    try {
      await this.run(args);
      return true;
    } catch {
      return false;
    }
  }

  private run(args: readonly string[]): Promise<{ stdout: string; stderr: string }> {
    return this.execFile("git", args, { cwd: this.cwd, env: this.env });
  }
}
