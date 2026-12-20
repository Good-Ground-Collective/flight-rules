import { readFileSync } from "node:fs";
import { Command, CommanderError, Option } from "commander";
import { semanticTypes } from "../../semantic-types.js";
import { z } from "zod";
import { RegistryCommandOperationClient } from "../../../operations/command-operation-client.js";
import type { CommitAttribution } from "../../git-executor/commit-attribution.schema.js";
import type { ActingIdentity } from "../../../github-app/acting-identity.schema.js";
import { SignedPushForceRefusedError } from "../../signed-push/signed-push-errors.js";
import { SignedPushResultSchema } from "../../signed-push/signed-push-result.schema.js";
import { GitIdentityEnv } from "../../git-executor/git-identity-env.js";
import { type GitExecutor } from "../../git-executor/git-executor.js";
import { NodeGitPassthrough } from "../../git-passthrough/git-passthrough.js";
import { RawGitInvocation } from "../../raw-git-invocation/raw-git-invocation.js";
import { GitDirForceGrantStore } from "../../force-grant/git-dir-force-grant-store.js";
import { ForceGrantHoursSchema } from "../../force-grant/force-grant-hours.js";
import { RawGitReasonSchema } from "../../raw-git-invocation/raw-git-reason.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
import { CheckoutLeaseGuard } from "../../checkout-lease/checkout-lease-guard.js";

// eslint-disable-next-line preflight/no-loose-functions -- collect is module-level behaviour awaiting a home on a service; tracked in KAN-39
function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

type GitCommitOptions = {
  type?: string;
  scope?: string;
  description?: string;
  file: string[];
  all?: boolean;
  amend?: boolean;
  force?: boolean;
  body?: string;
  bodyFile?: string;
  footer: string[];
  coAuthor: string[];
  model?: string;
};

type GitCheckoutOptions = {
  type: string;
  scope: string;
  description?: string;
  from?: string;
};

type GitPushOptions = {
  remote: string;
  setUpstream: boolean;
  force?: boolean;
};

type GitMergeOptions = {
  continue: boolean;
};

type GitForceGrantOptions = {
  hours?: string;
  revoke?: boolean;
};

type GitRawOptions = {
  reason: string;
};

/**
 * `checkout`, `merge`, `commit` and `push` run under the main checkout's lease
 * when they run in the main checkout, so two sessions never change it at once.
 * `getGitExecutor` supplies the executor a forced push or forced amend runs
 * through directly: force is a CLI-only capability, so the shared git-push and
 * git-commit operations that MCP serves have no force input.
 */
export function createGitCommand(
  registry: OperationRegistry,
  getGitExecutor: () => GitExecutor,
  guard: CheckoutLeaseGuard = new CheckoutLeaseGuard(),
  getCommitAttribution: () => Promise<CommitAttribution> = async () => ({}),
  getActingIdentity: () => ActingIdentity = () => ({ kind: "owner" }),
): Command {
  const git = new Command("git");
  const operations = new RegistryCommandOperationClient({ registry });
  const leased =
    <Args extends unknown[]>(action: (...args: Args) => Promise<void>) =>
    (...args: Args): Promise<void> =>
      guard.run(process.cwd(), () => action(...args));

  const commit = git
    .command("commit")
    .exitOverride()
    .option("--type <type>", "conventional commit type")
    .option("--scope <scope>", "conventional commit scope")
    .option("--description <description>", "commit description")
    .option(
      "--file <file>",
      "file to stage (repeatable); scopes the commit to exactly these paths. Omitting it commits the whole index; use --all to commit every tracked change instead",
      collect,
      [],
    )
    .addOption(
      new Option("-a, --all", "commit all tracked modifications and deletions, like git commit -a").conflicts(
        "file",
      ),
    )
    .option(
      "--amend",
      "rewrite HEAD. Without message flags HEAD's message is kept verbatim, stale version trailers included; with any message flag --type, --scope and --description are all required and the message is rebuilt",
    )
    .option("--force", "skip the published/merge-commit safety check on --amend")
    .option("--body <body>", "commit body (or use --body-file)")
    .option("--body-file <path>", "read the commit body from a file; wins over --body")
    .option("--footer <footer>", "commit footer (repeatable)", collect, [])
    .option(
      "--co-author <coAuthor>",
      'add a Co-authored-by trailer, as "Name <email>" (repeatable)',
      collect,
      [],
    )
    .option("--model <model>", "model identifier")
    .action(leased(async (opts: GitCommitOptions) => {
      const hasMessageFlag =
        [opts.type, opts.scope, opts.description, opts.body, opts.bodyFile, opts.model].some(
          (value) => value !== undefined,
        ) ||
        opts.footer.length > 0 ||
        opts.coAuthor.length > 0;
      if (!opts.amend || hasMessageFlag) {
        for (const [flag, value] of [
          ["--type", opts.type],
          ["--scope", opts.scope],
          ["--description", opts.description],
        ] as const) {
          if (value === undefined) commit.error(`error: required option '${flag}' not specified`);
        }
      }
      const commitOutput = z.object({ sha: z.string(), message: z.string(), amended: z.boolean() });
      if (opts.amend === true && opts.force === true) {
        const executor = getGitExecutor();
        const { identity, coAuthor } = await getCommitAttribution();
        const files = opts.file;
        const all = opts.all ?? false;
        await executor.stage(files);
        let message: string;
        if (hasMessageFlag) {
          const built = await operations.invoke(
            "commit-message",
            {
              type: opts.type,
              scope: opts.scope,
              description: opts.description,
              body: opts.bodyFile !== undefined ? readFileSync(opts.bodyFile, "utf8") : opts.body,
              footers: opts.footer,
              coAuthors: [...opts.coAuthor, ...(coAuthor === undefined ? [] : [coAuthor])],
              model: opts.model,
            },
            z.object({ message: z.string() }),
          );
          await executor.commit({ message: built.message, all, amend: true, files, identity });
          message = built.message;
        } else {
          await executor.commit({ amend: true, all, files, identity, coAuthor });
          message = await executor.getHeadMessage();
        }
        process.stdout.write(
          JSON.stringify({ sha: await executor.getCommitSha(), message, amended: true }) + "\n",
        );
        return;
      }
      const result = await operations.invoke(
        "git-commit",
        {
          ...(opts.type === undefined ? {} : { type: opts.type }),
          ...(opts.scope === undefined ? {} : { scope: opts.scope }),
          ...(opts.description === undefined ? {} : { description: opts.description }),
          body: opts.bodyFile !== undefined ? readFileSync(opts.bodyFile, "utf8") : opts.body,
          footers: opts.footer,
          coAuthors: opts.coAuthor,
          model: opts.model,
          files: opts.file,
          ...(opts.all === undefined ? {} : { all: opts.all }),
          ...(opts.amend === undefined ? {} : { amend: opts.amend }),
        },
        commitOutput,
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    }));

  git
    .command("checkout")
    .exitOverride()
    .requiredOption("--type <type>", `branch type (${semanticTypes.join(" | ")})`)
    .requiredOption("--scope <scope>", "ticket number / scope")
    .option("--description <description>", "short readable slug")
    .option("--from <base>", "existing branch to base the new branch on (for stacking)")
    .action(leased(async (opts: GitCheckoutOptions) => {
      const result = await operations.invoke(
        "git-checkout",
        {
          type: opts.type,
          scope: opts.scope,
          ...(opts.description === undefined ? {} : { description: opts.description }),
          ...(opts.from === undefined ? {} : { from: opts.from }),
        },
        z.object({
          branch: z.string(),
          from: z.string().nullable(),
          renamedFrom: z.string().nullable(),
        }),
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    }));

  git
    .command("push")
    .exitOverride()
    .option("--remote <remote>", "remote to push to", "origin")
    .option("--no-set-upstream", "do not set the upstream tracking ref")
    .option(
      "--force",
      "overwrite the remote branch using --force-with-lease. An agent's call asks the human to approve it unless a force grant is live",
    )
    .action(leased(async (opts: GitPushOptions) => {
      if (opts.force === true) {
        if (getActingIdentity().kind === "app") throw new SignedPushForceRefusedError();
        const executor = getGitExecutor();
        const branch = await executor.getCurrentBranch();
        await executor.push({ branch, remote: opts.remote, setUpstream: opts.setUpstream, force: true });
        const forced = SignedPushResultSchema.parse({
          branch,
          remote: opts.remote,
          setUpstream: opts.setUpstream,
          head: await executor.getCommitSha(),
          commits: [],
        });
        process.stdout.write(JSON.stringify(forced) + "\n");
        return;
      }
      const result = await operations.invoke(
        "git-push",
        {
          remote: opts.remote,
          setUpstream: opts.setUpstream,
        },
        SignedPushResultSchema,
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    }));

  git
    .command("merge")
    .exitOverride()
    .argument("[ref]", "branch, tag or commit to merge into the current branch")
    .option("--continue", "commit a conflicted merge once every path is resolved and staged", false)
    .action(leased(async (ref: string | undefined, opts: GitMergeOptions) => {
      const result = await operations.invoke(
        "git-merge",
        { ...(ref === undefined ? {} : { ref }), continue: opts.continue },
        z.object({
          ref: z.string().nullable(),
          sha: z.string(),
          fastForward: z.boolean(),
          upToDate: z.boolean(),
          continued: z.boolean(),
        }),
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    }));

  git
    .command("force-grant")
    .exitOverride()
    .description(
      "let agents on this repo force-push and force-amend without a permission prompt for a while, in every worktree. Run it yourself with the ! prefix; an agent's attempt is denied. CLI only; never an MCP tool",
    )
    .option("--hours <n>", "hours until the grant lapses, 1 to 24 (default 8)")
    .option("--revoke", "end the current grant now")
    .action((opts: GitForceGrantOptions) => {
      const store = new GitDirForceGrantStore({ cwd: process.cwd() });
      if (opts.revoke) {
        process.stdout.write(JSON.stringify({ revoked: store.revoke() }) + "\n");
        return;
      }
      const hours = ForceGrantHoursSchema.safeParse(opts.hours);
      if (!hours.success) {
        process.stderr.write(`error: ${hours.error.issues[0]?.message ?? "invalid --hours"}\n`);
        throw new CommanderError(1, "flight-rules.git-force-grant-hours", "");
      }
      const expiresAt = store.grant(hours.data);
      process.stdout.write(JSON.stringify({ expiresAt: expiresAt.toISOString() }) + "\n");
    });

  git
    .command("raw")
    .exitOverride()
    .description(
      "run git as given, recording why. Commit and merge messages from -m and -F lose Claude attribution (-F files are copied, never edited) and the commit gains a Flight-Rules-Raw trailer. Reused messages (-c, -C, --fixup, --squash, --amend without a message) are kept as they are. Revert, cherry-pick, pull, rebase and am commit as the acting identity with their messages untouched. Other subcommands run unchanged. CLI only; never an MCP tool",
    )
    .requiredOption("--reason <reason>", "why raw git is needed; one line, recorded on the commit")
    .argument("<git-args...>", "arguments for git, after a literal --")
    .action(async (gitArgs: string[], opts: GitRawOptions) => {
      const reason = RawGitReasonSchema.safeParse(opts.reason);
      if (!reason.success) {
        process.stderr.write(`error: ${reason.error.issues[0]?.message ?? "invalid --reason"}\n`);
        throw new CommanderError(1, "flight-rules.git-raw-reason", "");
      }
      const makesCommit = new RawGitInvocation({ args: gitArgs, reason: reason.data }).makesCommit();
      const attribution: CommitAttribution = makesCommit ? await getCommitAttribution() : {};
      const { identity, coAuthor } = attribution;
      const prepared = new RawGitInvocation({
        args: gitArgs,
        reason: reason.data,
        ...(coAuthor === undefined ? {} : { coAuthor }),
      }).prepare();
      try {
        if (prepared.note !== undefined) process.stderr.write(`${prepared.note}\n`);
        const code = await new NodeGitPassthrough({
          extraEnv: prepared.commits ? new GitIdentityEnv({ identity }).variables() : {},
        }).run(prepared.args);
        if (code !== 0) throw new CommanderError(code, "flight-rules.git-raw", "");
      } finally {
        prepared.cleanup();
      }
    });

  return git;
}
