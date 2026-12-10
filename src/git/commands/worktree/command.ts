import { Command } from "commander";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { branchNamer } from "../../branch-namer/branch-namer.js";
import { NodeGitExecutor, type GitExecutor } from "../../git-executor/git-executor.js";
import { LockfilePackageInstaller } from "../../package-installer/lockfile-package-installer.js";
import type { PackageInstaller } from "../../package-installer/package-installer.js";
import { GitDirWorktreeRegistry } from "../../worktree-registry/git-dir-worktree-registry.js";
import type { WorktreeRegistry } from "../../worktree-registry/worktree-registry.js";
import { WorktreeTicketSchema, type WorktreeRecord } from "../../worktree-registry/worktree-registry.schema.js";
import { GitRepositoryRootFinder } from "../../../hooks/mission-marker/repository-root-finder.js";
import type { Config } from "../../../shared/config.js";
import { UnknownWorktreeError, WorktreeHasWorkError, WorktreeRepositoryError } from "./worktree-errors.js";

const defaultWorktreeRoot = ".claude/worktrees";

const WorktreeCommandLocalPropsSchema = z.object({
  repositoryRoots: z.instanceof(GitRepositoryRootFinder).default(() => new GitRepositoryRootFinder()),
  git: z.custom<(cwd: string) => GitExecutor>((value) => typeof value === "function").default(() => (cwd: string) => new NodeGitExecutor({ cwd })),
  registry: z.custom<(cwd: string) => WorktreeRegistry>((value) => typeof value === "function").default(() => (cwd: string) => new GitDirWorktreeRegistry({ cwd })),
  installer: z.custom<PackageInstaller>((value) => typeof value === "object" && value !== null).default(() => new LockfilePackageInstaller()),
  cwd: z.custom<() => string>((value) => typeof value === "function").default(() => () => process.cwd()),
  now: z.custom<() => Date>((value) => typeof value === "function").default(() => () => new Date()),
});
export type WorktreeCommandLocalProps = z.input<typeof WorktreeCommandLocalPropsSchema>;

interface AddOptions {
  type: string;
  scope: string;
  description?: string;
  base: string;
}

/**
 * `worktree add` gives a ticket its own git worktree under the main
 * checkout's worktree root, on a branch cut from the freshly fetched
 * `origin/<base>`, and installs its dependencies. `worktree list` shows what
 * has been recorded for the repository. `worktree remove` takes a worktree
 * away only when nothing in it would be lost. Worktrees are never created
 * from, or switch to, the base branch itself.
 */
export function createWorktreeCommand(
  getConfig: () => Pick<Config, "worktreeRoot"> = () => ({}),
  localProps: WorktreeCommandLocalProps = {},
): Command {
  const local = WorktreeCommandLocalPropsSchema.parse(localProps);
  const worktree = new Command("worktree").description("give each ticket its own git worktree, created from the mission base, with dependencies installed");

  const mainCheckout = (): string => {
    const root = local.repositoryRoots.findMain(local.cwd());
    if (root === undefined) throw new WorktreeRepositoryError("worktrees belong to a git checkout; run this from the repository");
    return root;
  };
  const describe = (record: WorktreeRecord): Pick<WorktreeRecord, "ticket" | "path" | "branch" | "base"> => ({
    ticket: record.ticket,
    path: record.path,
    branch: record.branch,
    base: record.base,
  });

  worktree
    .command("add")
    .description("create the ticket's worktree from origin/<base>, record it and install its dependencies; prints one JSON line")
    .argument("<ticket>", "ticket id; names the worktree directory")
    .requiredOption("--type <type>", "semantic type of the branch")
    .requiredOption("--scope <scope>", "scope of the branch, usually the ticket id")
    .option("--description <slug>", "branch description slug")
    .requiredOption("--base <base>", "branch the work starts from; fetched from origin, never checked out")
    .action(async (ticketArgument: string, opts: AddOptions) => {
      const ticket = WorktreeTicketSchema.parse(ticketArgument);
      const main = mainCheckout();
      const registry = local.registry(main);

      const existing = registry.find(ticket);
      if (existing !== undefined && existsSync(existing.path)) {
        process.stdout.write(JSON.stringify({ worktree: "existing", ...describe(existing) }) + "\n");
        return;
      }

      const branch = branchNamer.name({ type: opts.type, scope: opts.scope, ...(opts.description === undefined ? {} : { description: opts.description }) });
      const root = resolve(main, getConfig().worktreeRoot ?? defaultWorktreeRoot);
      const path = join(root, ticket);
      const git = local.git(main);

      if (existing !== undefined) await git.worktreePrune();
      await git.fetch("origin", opts.base);
      await git.worktreeAdd(path, branch, `origin/${opts.base}`);
      registry.record({ ticket, path, branch, base: opts.base, createdAt: local.now().toISOString() });

      if (!(await git.isIgnored(path))) {
        process.stderr.write(`warning: ${root} is not gitignored; add it to .gitignore so worktrees do not show up as untracked files\n`);
      }

      const install = await local.installer.install(path);
      process.stdout.write(JSON.stringify({ worktree: "added", ticket, path, branch, base: opts.base, install }) + "\n");
    });

  worktree
    .command("list")
    .description("print the worktrees recorded for this repository, and whether each directory still exists, as one JSON line")
    .action(() => {
      const worktrees = local.registry(mainCheckout()).list().map((record) => ({ ...record, exists: existsSync(record.path) }));
      process.stdout.write(JSON.stringify({ worktrees }) + "\n");
    });

  worktree
    .command("remove")
    .description("remove a clean worktree whose branch has no unpushed commits, and forget it; never forces")
    .argument("<ticket>", "ticket id the worktree was added for")
    .action(async (ticketArgument: string) => {
      const ticket = WorktreeTicketSchema.parse(ticketArgument);
      const main = mainCheckout();
      const registry = local.registry(main);
      const git = local.git(main);

      const record = registry.find(ticket);
      if (record === undefined) throw new UnknownWorktreeError(ticket);

      if (!existsSync(record.path)) {
        await git.worktreePrune();
      } else {
        if (!(await git.isClean(record.path))) {
          throw new WorktreeHasWorkError({ ticket, path: record.path, reason: "has uncommitted changes" });
        }
        if ((await git.unpushedCommits(record.path, record.base)) > 0) {
          throw new WorktreeHasWorkError({ ticket, path: record.path, reason: `has commits on ${record.branch} that are not pushed` });
        }
        await git.worktreeRemove(record.path);
      }

      registry.forget(ticket);
      process.stdout.write(JSON.stringify({ worktree: "removed", ...describe(record) }) + "\n");
    });

  return worktree;
}
