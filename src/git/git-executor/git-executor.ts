import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { branchNamer, type BranchSpec } from "../branch-namer/branch-namer.js";
export type { BranchSpec } from "../branch-namer/branch-namer.js";
export { MergeConflictError, NoMergeInProgressError } from "./merge-errors.js";
import { MergeConflictError, NoMergeInProgressError } from "./merge-errors.js";
export { MissingBranchError } from "./missing-branch-error.js";
import { MissingBranchError } from "./missing-branch-error.js";
import { GitIdentityEnv } from "./git-identity-env.js";
import { CommitAttributionSchema, type CommitAttribution } from "./commit-attribution.schema.js";
import { CoAuthorTrailers } from "../commit-message-builder/co-author-trailers.js";
import type { GitIdentity } from "../git-identity/git-identity.schema.js";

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
  force: z.boolean().default(false).describe("Overwrite the remote branch with --force-with-lease, which refuses when the remote holds commits the local clone has not fetched"),
});

export type PushSpec = z.input<typeof PushSpecSchema>;

/** A working tree git knows about: the main checkout or a linked worktree. */
export interface WorktreeEntry {
  path: string;
  branch: string | null;
  head: string;
}

/** What a merge did to the current branch. */
export interface MergeResult {
  fastForward: boolean;
  upToDate: boolean;
}

export const CommitSpecSchema = z
  .object({
    identity: CommitAttributionSchema.shape.identity,
    coAuthor: CommitAttributionSchema.shape.coAuthor,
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
  /**
   * Stages `files`. A path that exists only in HEAD is a deletion `git rm`
   * already staged, so it is skipped rather than handed to `git add`; a path
   * that matches nothing in HEAD, the index or the working tree throws.
   */
  stage(files: string[]): Promise<void>;
  /**
   * Restricted to `files` when given: anything else in the index is left
   * behind. `all` also commits tracked modifications and deletions; `amend`
   * rewrites HEAD, reusing its message when `message` is omitted.
   *
   * With an `identity`, an amend also resets the author so the identity takes
   * effect. A `coAuthor` is added as a Co-authored-by trailer unless the
   * message already credits that email, so an amend that hands a commit to the
   * bot keeps the owner's credit.
   *
   * Files are passed with `--only` so the commit takes exactly those paths.
   * The commit uses `--cleanup=whitespace` so a configured
   * `commit.cleanup=strip` cannot eat markdown `#` lines, which git would
   * otherwise also strip from a reused `--no-edit` message.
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
  /**
   * Undoes `checkout` of a branch that gained no commits: returns to
   * `returnTo` (a detached HEAD when it is `HEAD`) and deletes `branch`.
   * Working tree and index changes stay where they were.
   */
  abandonBranch(branch: string, returnTo: string): Promise<void>;
  getCurrentBranch(): Promise<string>;
  push(spec: PushSpec): Promise<void>;
  /**
   * Merges `ref` into the current branch with git's default message; throws `MergeConflictError` when it stops on conflicts.
   * The merge runs without an identity; whether it made a merge commit is read from the outcome (a new HEAD with two
   * parents whose first is the pre-merge HEAD), so merge.ff=false and --no-ff branch options are covered. Only then is
   * `attribution` called, and the commit amended with the identity (--reset-author) and co-author trailer; if the
   * attribution is refused the merge is undone. A fast-forward, even onto a merge commit someone else made, or an
   * up-to-date merge never resolves an identity and is never rewritten.
   */
  merge(ref: string, attribution?: () => Promise<CommitAttribution>): Promise<MergeResult>;
  /** Commits a conflicted merge once every path is resolved and staged. Runs bare `commit --no-edit` so the MERGE_MSG git prepared is kept (`commit()` would override it with `-m`). */
  continueMerge(attribution?: CommitAttribution): Promise<void>;
  /** Fetches `ref` from `remote`, updating its remote-tracking branch. */
  fetch(remote: string, ref: string): Promise<void>;
  /**
   * Opens `branch` in a new worktree at `path`. A branch that already exists
   * locally is checked out as it is. A branch that exists only on `origin` is
   * checked out tracking `origin/<branch>`, so remediation resumes the pushed
   * work. Otherwise the branch is created at `from` without tracking it, so
   * the first push sets the upstream.
   */
  worktreeAdd(path: string, branch: string, from: string): Promise<void>;
  /**
   * Opens the existing `branch` in a new worktree at `path`: the local branch
   * when there is one, otherwise `origin/<branch>` with tracking. Never creates
   * a branch from anywhere else; throws `MissingBranchError` when the branch
   * exists neither locally nor on `origin`, before touching the worktrees.
   */
  worktreeCheckout(path: string, branch: string): Promise<void>;
  /** Removes the worktree at `path`; never forces, so git refuses a worktree with local changes. */
  worktreeRemove(path: string): Promise<void>;
  /** Forgets worktrees whose directory no longer exists. */
  worktreePrune(): Promise<void>;
  worktreeList(): Promise<WorktreeEntry[]>;
  /** Whether the working tree at `cwd` has no modified, staged or untracked files. */
  isClean(cwd: string): Promise<boolean>;
  /** Commits at `cwd` that no upstream holds; with no upstream, commits not on `origin/<base>`. */
  unpushedCommits(cwd: string, base: string): Promise<number>;
  /** Every path at `cwd` with a staged, unstaged or untracked change, untracked files listed one by one; a rename lists both its paths. */
  changedPaths(cwd: string): Promise<string[]>;
  /** Whether git ignores `path`, judged by ignore rules alone so a tracked path still counts. */
  isIgnored(path: string): Promise<boolean>;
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
    const present: string[] = [];
    for (const file of files) {
      if (await this.lists(["ls-files", "--cached", "--others", "--", file])) present.push(file);
      // Only in HEAD means `git rm` already staged the deletion; `git add` would reject the path.
      else if (!(await this.lists(["ls-tree", "-r", "--name-only", "HEAD", "--", file])))
        throw new Error(`cannot stage ${file}: it matches nothing in HEAD, the index or the working tree`);
    }
    if (present.length === 0) return;
    await this.run(["add", "--", ...present]);
  }

  async commit(spec: CommitSpec): Promise<void> {
    const { message, files, all, amend, identity, coAuthor } = CommitSpecSchema.parse(spec);
    const trailer =
      coAuthor !== undefined && !(await this.alreadyCredits(coAuthor, message)) ? this.coAuthorTrailer(coAuthor) : [];
    await this.run(
      [
        "commit",
        "--cleanup=whitespace",
        ...(all ? ["-a"] : []),
        ...(amend ? ["--amend", ...(identity === undefined ? [] : ["--reset-author"])] : []),
        ...(message === undefined ? ["--no-edit"] : ["-m", message]),
        ...trailer,
        ...(files.length > 0 ? ["--only", "--", ...files] : []),
      ],
      this.cwd,
      this.identityEnv(identity),
    );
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
    if (current === branch) return { branch, renamedFrom: null };
    if (await this.isDisposableWorktreeBranch(current, from)) {
      await this.run(["branch", "-m", branch]);
      return { branch, renamedFrom: current };
    }
    return { branch: await this.checkout(spec, from), renamedFrom: null };
  }

  async abandonBranch(branch: string, returnTo: string): Promise<void> {
    await this.run(returnTo === "HEAD" ? ["checkout", "--detach"] : ["checkout", returnTo]);
    await this.run(["branch", "-D", branch]);
  }

  async getCurrentBranch(): Promise<string> {
    const { stdout } = await this.run(["rev-parse", "--abbrev-ref", "HEAD"]);
    return stdout.trim();
  }

  async push(spec: PushSpec): Promise<void> {
    const parsed = PushSpecSchema.parse(spec);
    const args = ["push"];
    if (parsed.force) args.push("--force-with-lease");
    if (parsed.setUpstream) args.push("--set-upstream");
    args.push(parsed.remote, parsed.branch);
    await this.run(args);
  }

  async merge(ref: string, attribution: () => Promise<CommitAttribution> = async () => ({})): Promise<MergeResult> {
    const before = await this.getCommitSha();
    try {
      await this.run(["merge", "--no-edit", "--", ref]);
    } catch (error) {
      if (await this.mergeInProgress()) {
        throw new MergeConflictError(await this.conflictMessage(ref), { cause: error });
      }
      throw error;
    }

    const after = await this.getCommitSha();
    if (after === before) return { fastForward: false, upToDate: true };
    if (!(await this.isMergeCommitOn(before))) return { fastForward: true, upToDate: false };

    const { identity, coAuthor } = await this.resolveAttributionOrUndoMerge(attribution, before);
    if (identity !== undefined || coAuthor !== undefined) {
      await this.run(
        [
          "commit",
          "--amend",
          "--no-edit",
          "--cleanup=whitespace",
          ...(identity === undefined ? [] : ["--reset-author"]),
          ...(coAuthor === undefined ? [] : this.coAuthorTrailer(coAuthor)),
        ],
        this.cwd,
        this.identityEnv(identity),
      );
    }
    return { fastForward: false, upToDate: false };
  }

  async continueMerge(attribution: CommitAttribution = {}): Promise<void> {
    const { identity, coAuthor } = CommitAttributionSchema.parse(attribution);
    if (!(await this.mergeInProgress())) throw new NoMergeInProgressError();
    const unmerged = await this.unmergedPaths();
    if (unmerged.length > 0) {
      throw new MergeConflictError(
        `unresolved conflicts remain in: ${unmerged.join(", ")}. Resolve them, stage them, then run \`flight-rules git merge --continue\``,
      );
    }
    await this.run(
      ["commit", "--no-edit", ...(coAuthor === undefined ? [] : this.coAuthorTrailer(coAuthor))],
      this.cwd,
      this.identityEnv(identity),
    );
  }

  async fetch(remote: string, ref: string): Promise<void> {
    await this.run(["fetch", remote, ref]);
  }

  async worktreeAdd(path: string, branch: string, from: string): Promise<void> {
    if (await this.succeeds(["show-ref", "--verify", "--quiet", `refs/heads/${branch}`])) {
      await this.run(["worktree", "add", path, branch]);
      return;
    }
    if (await this.succeeds(["fetch", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`])) {
      await this.run(["worktree", "add", "--track", "-b", branch, path, `origin/${branch}`]);
      return;
    }
    await this.run(["worktree", "add", "--no-track", "-b", branch, path, from]);
  }

  async worktreeCheckout(path: string, branch: string): Promise<void> {
    if (await this.succeeds(["show-ref", "--verify", "--quiet", `refs/heads/${branch}`])) {
      await this.run(["worktree", "add", path, branch]);
      return;
    }
    if (await this.succeeds(["fetch", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`])) {
      await this.run(["worktree", "add", "--track", "-b", branch, path, `origin/${branch}`]);
      return;
    }
    throw new MissingBranchError(branch);
  }

  async worktreeRemove(path: string): Promise<void> {
    await this.run(["worktree", "remove", path]);
  }

  async worktreePrune(): Promise<void> {
    await this.run(["worktree", "prune"]);
  }

  async worktreeList(): Promise<WorktreeEntry[]> {
    const { stdout } = await this.run(["worktree", "list", "--porcelain"]);
    return stdout
      .split("\n\n")
      .map((block) => block.trim())
      .filter((block) => block !== "")
      .map((block) => {
        const fields = new Map(
          block.split("\n").map((line) => {
            const space = line.indexOf(" ");
            return space === -1 ? [line, ""] : [line.slice(0, space), line.slice(space + 1)];
          }),
        );
        const ref = fields.get("branch");
        return {
          path: fields.get("worktree") ?? "",
          branch: ref === undefined ? null : ref.replace(/^refs\/heads\//, ""),
          head: fields.get("HEAD") ?? "",
        };
      });
  }

  async isClean(cwd: string): Promise<boolean> {
    const { stdout } = await this.run(["status", "--porcelain"], cwd);
    return stdout.trim() === "";
  }

  async unpushedCommits(cwd: string, base: string): Promise<number> {
    const hasUpstream = await this.succeeds(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], cwd);
    const range = hasUpstream ? ["@{u}..HEAD"] : ["HEAD", "--not", `origin/${base}`];
    const { stdout } = await this.run(["rev-list", "--count", ...range], cwd);
    return Number(stdout.trim());
  }

  async changedPaths(cwd: string): Promise<string[]> {
    const { stdout } = await this.run(["status", "--porcelain=v1", "-z", "--untracked-files=all"], cwd);
    const entries = stdout.split("\0").filter((entry) => entry !== "");
    const paths: string[] = [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index] ?? "";
      paths.push(entry.slice(3));
      if (entry[0] === "R" || entry[0] === "C" || entry[1] === "R" || entry[1] === "C") {
        index += 1;
        const origin = entries[index];
        if (origin !== undefined) paths.push(origin);
      }
    }
    return paths;
  }

  async isIgnored(path: string): Promise<boolean> {
    return this.succeeds(["check-ignore", "-q", "--no-index", path]);
  }

  /** Resolves and validates the attribution for a merge commit just made; when it is refused the merge is undone so nothing is left committed. */
  private async resolveAttributionOrUndoMerge(
    attribution: () => Promise<CommitAttribution>,
    before: string,
  ): Promise<CommitAttribution> {
    try {
      return CommitAttributionSchema.parse(await attribution());
    } catch (error) {
      await this.run(["reset", "--merge", before]);
      throw error;
    }
  }

  private mergeInProgress(): Promise<boolean> {
    return this.succeeds(["rev-parse", "-q", "--verify", "MERGE_HEAD"]);
  }

  private async unmergedPaths(): Promise<string[]> {
    const { stdout } = await this.run(["diff", "--name-only", "--diff-filter=U"]);
    return stdout.split("\n").filter((path) => path !== "");
  }

  private async conflictMessage(ref: string): Promise<string> {
    const unmerged = await this.unmergedPaths();
    return `merge of ${ref} stopped on conflicts in: ${unmerged.join(", ")}. Resolve them, stage them, then run \`flight-rules git merge --continue\``;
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

  /** Whether a listing command prints anything; a failure (such as no HEAD yet) counts as empty. */
  private async lists(args: readonly string[]): Promise<boolean> {
    try {
      const { stdout } = await this.run(args);
      return stdout.trim() !== "";
    } catch {
      return false;
    }
  }

  private async succeeds(args: readonly string[], cwd?: string): Promise<boolean> {
    try {
      await this.run(args, cwd);
      return true;
    } catch {
      return false;
    }
  }

  /** Whether HEAD is a merge commit whose first parent is `before`, which only a merge this call made can be. */
  private async isMergeCommitOn(before: string): Promise<boolean> {
    const { stdout } = await this.run(["rev-list", "--parents", "-n", "1", "HEAD"]);
    const [, ...parents] = stdout.trim().split(/\s+/);
    return parents.length > 1 && parents[0] === before;
  }

  /** Whether `message`, or HEAD's message when it is omitted, already has a Co-authored-by trailer for the same email. */
  private async alreadyCredits(coAuthor: string, message: string | undefined): Promise<boolean> {
    const email = CoAuthorTrailers.emailOf(`Co-authored-by: ${coAuthor}`);
    const existing = message ?? (await this.getHeadMessage());
    return existing.split("\n").some((line) => CoAuthorTrailers.emailOf(line) === email);
  }

  private coAuthorTrailer(coAuthor: string): string[] {
    return ["--trailer", `Co-authored-by: ${coAuthor}`];
  }

  private identityEnv(identity: GitIdentity | undefined): Record<string, string> {
    return new GitIdentityEnv({ identity }).variables();
  }

  private run(
    args: readonly string[],
    cwd: string = this.cwd,
    extraEnv: NodeJS.ProcessEnv = {},
  ): Promise<{ stdout: string; stderr: string }> {
    return this.execFile("git", args, { cwd, env: { ...this.env, ...extraEnv } });
  }
}
