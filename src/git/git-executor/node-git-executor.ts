import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { z } from "zod";
import { branchNamer, type BranchSpec } from "../branch-namer/branch-namer.js";
import { MergeConflictError, NoMergeInProgressError } from "./merge-errors.js";
import { MissingBranchError } from "./missing-branch-error.js";
import { GitIdentityEnv } from "./git-identity-env.js";
import { CommitAttributionSchema, type CommitAttribution } from "./commit-attribution.schema.js";
import {
  CommitSpecSchema,
  NodeGitExecutorPropsSchema,
  PushSpecSchema,
  type CommitSpec,
  type ExecFileFn,
  type PushSpec,
} from "./git-executor.schema.js";
import { CoAuthorTrailers } from "../commit-message-builder/co-author-trailers.js";
import type { GitIdentity } from "../git-identity/git-identity.schema.js";
import type { BranchStart, GitExecutor, MergeResult, WorktreeEntry } from "./git-executor.js";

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
      await this.run(["merge", "--no-edit", "--no-commit", "--", ref], this.cwd, await this.mergeIdentityEnv());
    } catch (error) {
      if (await this.mergeInProgress()) {
        throw new MergeConflictError(await this.conflictMessage(ref), { cause: error });
      }
      throw error;
    }

    if (!(await this.mergeInProgress())) {
      const after = await this.getCommitSha();
      return after === before ? { fastForward: false, upToDate: true } : { fastForward: true, upToDate: false };
    }

    const { identity, coAuthor } = await this.resolveAttributionOrAbortMerge(attribution);
    try {
      await this.run(
        [
          "commit",
          "--no-edit",
          "--cleanup=whitespace",
          ...(coAuthor === undefined ? [] : this.coAuthorTrailer(coAuthor)),
        ],
        this.cwd,
        this.identityEnv(identity),
      );
    } catch (error) {
      await this.run(["merge", "--abort"]);
      throw error;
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

  /** Resolves and validates the attribution for a merge awaiting its commit; when it is refused the merge is aborted so nothing is left half done. */
  private async resolveAttributionOrAbortMerge(attribution: () => Promise<CommitAttribution>): Promise<CommitAttribution> {
    try {
      return CommitAttributionSchema.parse(await attribution());
    } catch (error) {
      await this.run(["merge", "--abort"]);
      throw error;
    }
  }

  /** git refuses to start a merge without a committer identity, so a machine with none gets a stand-in; the commit that ends the merge replaces it. */
  private async mergeIdentityEnv(): Promise<Record<string, string>> {
    if (await this.succeeds(["var", "GIT_COMMITTER_IDENT"])) return {};
    return new GitIdentityEnv({ identity: { name: "flight-rules", email: "flight-rules@users.noreply.github.com" } }).variables();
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
