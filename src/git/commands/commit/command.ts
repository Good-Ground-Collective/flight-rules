import { readFileSync } from "node:fs";
import { Command, Option } from "commander";
import { semanticTypes } from "../../semantic-types.js";
import { z } from "zod";
import { RegistryCommandOperationClient } from "../../../operations/command-operation-client.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";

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
};

type GitMergeOptions = {
  continue: boolean;
};

export function createGitCommand(registry: OperationRegistry): Command {
  const git = new Command("git");
  const operations = new RegistryCommandOperationClient({ registry });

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
    .option("--model <model>", "model identifier")
    .action(async (opts: GitCommitOptions) => {
      const hasMessageFlag =
        [opts.type, opts.scope, opts.description, opts.body, opts.bodyFile, opts.model].some(
          (value) => value !== undefined,
        ) || opts.footer.length > 0;
      if (!opts.amend || hasMessageFlag) {
        for (const [flag, value] of [
          ["--type", opts.type],
          ["--scope", opts.scope],
          ["--description", opts.description],
        ] as const) {
          if (value === undefined) commit.error(`error: required option '${flag}' not specified`);
        }
      }
      const result = await operations.invoke(
        "git-commit",
        {
          ...(opts.type === undefined ? {} : { type: opts.type }),
          ...(opts.scope === undefined ? {} : { scope: opts.scope }),
          ...(opts.description === undefined ? {} : { description: opts.description }),
          body: opts.bodyFile !== undefined ? readFileSync(opts.bodyFile, "utf8") : opts.body,
          footers: opts.footer,
          model: opts.model,
          files: opts.file,
          ...(opts.all === undefined ? {} : { all: opts.all }),
          ...(opts.amend === undefined ? {} : { amend: opts.amend }),
          ...(opts.force === undefined ? {} : { force: opts.force }),
        },
        z.object({ sha: z.string(), message: z.string(), amended: z.boolean() }),
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    });

  git
    .command("checkout")
    .exitOverride()
    .requiredOption("--type <type>", `branch type (${semanticTypes.join(" | ")})`)
    .requiredOption("--scope <scope>", "ticket number / scope")
    .option("--description <description>", "short readable slug")
    .option("--from <base>", "existing branch to base the new branch on (for stacking)")
    .action(async (opts: GitCheckoutOptions) => {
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
    });

  git
    .command("push")
    .exitOverride()
    .option("--remote <remote>", "remote to push to", "origin")
    .option("--no-set-upstream", "do not set the upstream tracking ref")
    .action(async (opts: GitPushOptions) => {
      const result = await operations.invoke(
        "git-push",
        { remote: opts.remote, setUpstream: opts.setUpstream },
        z.object({ branch: z.string(), remote: z.string(), setUpstream: z.boolean() }),
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    });

  git
    .command("merge")
    .exitOverride()
    .argument("[ref]", "branch, tag or commit to merge into the current branch")
    .option("--continue", "commit a conflicted merge once every path is resolved and staged", false)
    .action(async (ref: string | undefined, opts: GitMergeOptions) => {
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
    });

  return git;
}
