import { existsSync, lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { branchNamer } from "../git/branch-namer/branch-namer.js";
import { DefaultCommitMessageBuilder } from "../git/commit-message-builder/commit-message-builder.js";
import { CommitMessageInputSchema } from "../git/commit-message-builder/commit-message.schema.js";
import type { CommitAttribution } from "../git/git-executor/commit-attribution.schema.js";
import type { GitExecutor } from "../git/git-executor/git-executor.js";
import { DetachedHeadMergeError } from "../git/git-executor/merge-errors.js";
import { SignedPushResultSchema, type SignedPushResult } from "../git/signed-push/signed-push-result.schema.js";
import type { SignedPusher } from "../git/signed-push/signed-pusher.js";
import type { ConfigStore, ConfigScope } from "../shared/config-store.js";
import { configScopes } from "../shared/config-store.js";
import type { OperationEffect } from "./operation.schema.js";
import type { OperationDescriptor } from "./operation-registry.js";

export const ConfigScopeSchema = z.enum(configScopes);
const ConfigSetInputSchema = z
  .object({
    key: z.string().min(1),
    values: z.array(z.string()).min(1),
    scope: ConfigScopeSchema.optional(),
  })
  .strict();
const ConfigUnsetInputSchema = z
  .object({ key: z.string().min(1), scope: ConfigScopeSchema.optional() })
  .strict();
const commitMessageFields = ["type", "scope", "description", "body", "footers", "model", "coAuthors"] as const;
const GitCommitInputSchema = CommitMessageInputSchema.extend({
  type: CommitMessageInputSchema.shape.type.optional(),
  scope: CommitMessageInputSchema.shape.scope.optional(),
  description: CommitMessageInputSchema.shape.description.optional(),
  files: z.array(z.string()).default([]),
  all: z.boolean().default(false),
  amend: z.boolean().default(false),
})
  .strict()
  .superRefine((input, ctx) => {
    const hasMessageFlag = commitMessageFields.some((field) => {
      const value = input[field];
      return Array.isArray(value) ? value.length > 0 : value !== undefined;
    });
    if (!input.amend || hasMessageFlag) {
      for (const field of ["type", "scope", "description"] as const) {
        if (input[field] === undefined)
          ctx.addIssue({ code: "custom", path: [field], message: `${field} is required` });
      }
    }
    if (input.all && input.files.length > 0)
      ctx.addIssue({ code: "custom", path: ["all"], message: "all cannot be combined with files" });
  });
const GitCheckoutInputSchema = z
  .object({
    type: z.string().min(1),
    scope: z.string().min(1),
    description: z.string().optional(),
    from: z.string().optional(),
  })
  .strict();
const GitPushInputSchema = z
  .object({
    remote: z.string().min(1).default("origin"),
    setUpstream: z.boolean().default(true),
  })
  .strict();
const GitMergeInputSchema = z
  .object({ ref: z.string().min(1).refine((ref) => !ref.startsWith("-"), "ref must not start with '-'").optional(), continue: z.boolean().default(false) })
  .strict()
  .superRefine((input, ctx) => {
    if ((input.ref === undefined) === !input.continue) {
      ctx.addIssue({
        code: "custom",
        message: "pass exactly one of a ref to merge or --continue",
      });
    }
  });
const CommitMessageOutputSchema = z.object({ message: z.string() });
const BranchNameInputSchema = z
  .object({ type: z.string().min(1), scope: z.string().min(1), description: z.string().optional() })
  .strict();
const ConfigOperationPolicySchema = z
  .object({
    scopes: z.array(ConfigScopeSchema).default(["project", "local"]),
    roots: z.array(z.string().min(1)).default([]),
  })
  .strict();
const GitConfigOperationsPropsSchema = z.object({
  cwd: z.string().min(1),
  configStore: z.custom<ConfigStore>((value) => typeof value === "object" && value !== null),
  git: z.custom<GitExecutor>((value) => typeof value === "object" && value !== null),
  configPolicy: ConfigOperationPolicySchema.default({ scopes: ["project", "local"], roots: [] }),
  binPath: z.string().default(process.argv[1] ?? ""),
  agentEnv: z.string().optional(),
  getCommitAttribution: z
    .custom<() => Promise<CommitAttribution>>((value) => typeof value === "function")
    .default(() => async () => ({}))
    .describe("Reads who commits are made as and the co-author they credit when a commit is made, never when the operations are built"),
  getSignedPusher: z
    .custom<() => SignedPusher | undefined>((value) => typeof value === "function")
    .default(() => () => undefined)
    .describe("Reads the signed pusher when a push is made, never when the operations are built; undefined means the push runs as plain git push"),
});

export interface ConfigOperationPolicy {
  scopes: ConfigScope[];
  roots: string[];
}

export interface GitConfigOperations {
  operations(): OperationDescriptor[];
}

export class LaunchConfigOperationDeniedError extends Error {
  override name = "LaunchConfigOperationDeniedError";
}

export class AmendRefusedError extends Error {
  override name = "AmendRefusedError";
}

/** Shared config and git behavior bound to one checkout and its launch-time write policy. */
export class DefaultGitConfigOperations implements GitConfigOperations {
  private readonly props: z.infer<typeof GitConfigOperationsPropsSchema>;
  private readonly allowedScopes: Set<ConfigScope>;
  private readonly allowedRoots: string[];

  constructor(props: z.input<typeof GitConfigOperationsPropsSchema>) {
    this.props = GitConfigOperationsPropsSchema.parse(props);
    this.allowedScopes = new Set(this.props.configPolicy.scopes);
    const roots =
      this.props.configPolicy.roots.length === 0 ? [this.props.cwd] : this.props.configPolicy.roots;
    this.allowedRoots = [...new Set(roots.map((root) => realpathSync(root)))];
  }

  operations(): OperationDescriptor[] {
    return [
      this.descriptor(
        "config-set",
        "Set a value in an allowed configuration scope.",
        ["write", "process"],
        ["config", "set"],
        ConfigSetInputSchema,
        z.object({
          key: z.string(),
          scope: ConfigScopeSchema,
          path: z.string(),
          warning: z.string().optional(),
        }),
        (input) => this.setConfig(input),
      ),
      this.descriptor(
        "config-unset",
        "Remove a value from an allowed configuration scope.",
        ["write", "process"],
        ["config", "unset"],
        ConfigUnsetInputSchema,
        z.object({ key: z.string(), scope: ConfigScopeSchema, path: z.string() }),
        (input) => this.unsetConfig(input),
      ),
      this.descriptor(
        "git-commit",
        "Create a conventional commit in the launch checkout.",
        ["write", "process"],
        ["git", "commit"],
        GitCommitInputSchema,
        z.object({ sha: z.string(), message: z.string(), amended: z.boolean() }),
        (input) => this.commit(input),
      ),
      this.descriptor(
        "git-checkout",
        "Start a conventional branch in the launch checkout.",
        ["write", "process"],
        ["git", "checkout"],
        GitCheckoutInputSchema,
        z.object({
          branch: z.string(),
          from: z.string().nullable(),
          renamedFrom: z.string().nullable(),
        }),
        (input) => this.checkout(input),
      ),
      this.descriptor(
        "git-push",
        "Push the current branch from the launch checkout.",
        ["write", "network", "process"],
        ["git", "push"],
        GitPushInputSchema,
        SignedPushResultSchema,
        (input) => this.push(input),
      ),
      this.descriptor(
        "git-merge",
        "Merge a ref into the current branch in the launch checkout.",
        ["write", "process"],
        ["git", "merge"],
        GitMergeInputSchema,
        z.object({
          ref: z.string().nullable(),
          sha: z.string(),
          fastForward: z.boolean(),
          upToDate: z.boolean(),
          continued: z.boolean(),
        }),
        (input) => this.merge(input),
      ),
      this.descriptor(
        "commit-message",
        "Build the conventional commit message without writing a file.",
        ["read", "process"],
        ["commit-message"],
        CommitMessageInputSchema,
        CommitMessageOutputSchema,
        (input) => ({ message: this.message(input) }),
      ),
      this.descriptor(
        "branch-name",
        "Build the conventional branch name without changing git state.",
        ["read", "process"],
        ["branch-name"],
        BranchNameInputSchema,
        z.object({ branch: z.string() }),
        (input) => ({
          branch: branchNamer.name({
            type: input.type,
            scope: input.scope,
            ...(input.description === undefined ? {} : { description: input.description }),
          }),
        }),
      ),
    ];
  }

  private descriptor<TInput, TOutput>(
    id: string,
    description: string,
    effects: OperationEffect[],
    path: string[],
    inputSchema: z.ZodType<TInput>,
    outputSchema: z.ZodType<TOutput>,
    handler: (input: TInput) => TOutput | Promise<TOutput>,
  ): OperationDescriptor<TInput, TOutput> {
    return {
      id,
      description,
      effects,
      cli: { path, aliases: [] },
      inputSchema,
      outputSchema,
      handler,
    };
  }

  private setConfig(input: z.infer<typeof ConfigSetInputSchema>) {
    const scope = input.scope ?? this.props.configStore.defaultScopeFor(input.key);
    const path = this.authorizeConfigWrite(scope);
    this.props.configStore.set(input.key, input.values, scope);
    const shadowedBy = this.props.configStore.shadowingScope(input.key, scope);
    return {
      key: input.key,
      scope,
      path,
      ...(shadowedBy === undefined
        ? {}
        : {
            warning: `${input.key} is also set in ${shadowedBy} scope (${this.props.configStore.pathFor(shadowedBy)}), which takes precedence`,
          }),
    };
  }

  private unsetConfig(input: z.infer<typeof ConfigUnsetInputSchema>) {
    const scope = input.scope ?? this.props.configStore.defaultScopeFor(input.key);
    const path = this.authorizeConfigWrite(scope);
    this.props.configStore.unset(input.key, scope);
    return { key: input.key, scope, path };
  }

  private authorizeConfigWrite(scope: ConfigScope): string {
    if (!this.allowedScopes.has(scope))
      throw new LaunchConfigOperationDeniedError(
        `Configuration scope "${scope}" is not allowed by launch policy`,
      );
    const path = this.props.configStore.pathFor(scope);
    const absolutePath = isAbsolute(path) ? path : resolve(this.props.cwd, path);
    this.rejectDanglingSymlinks(absolutePath);
    let existingPath = existsSync(absolutePath) ? absolutePath : dirname(absolutePath);
    while (!existsSync(existingPath)) {
      const parent = dirname(existingPath);
      if (parent === existingPath)
        throw new LaunchConfigOperationDeniedError(
          `Configuration path has no existing parent: ${path}`,
        );
      existingPath = parent;
    }
    const resolvedExistingPath = realpathSync(existingPath);
    const target = existsSync(absolutePath)
      ? resolvedExistingPath
      : resolve(resolvedExistingPath, relative(existingPath, absolutePath));
    if (
      !this.allowedRoots.some((root) => {
        const rel = relative(root, target);
        return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
      })
    )
      throw new LaunchConfigOperationDeniedError(
        `Configuration path escapes launch roots: ${path}`,
      );
    return path;
  }

  private rejectDanglingSymlinks(path: string): void {
    const root = parse(path).root;
    let current = root;
    for (const part of path.slice(root.length).split(sep).filter(Boolean)) {
      current = join(current, part);
      try {
        if (!lstatSync(current).isSymbolicLink()) continue;
      } catch {
        break;
      }
      try {
        realpathSync(current);
      } catch {
        throw new LaunchConfigOperationDeniedError(
          `Configuration path contains an unresolved symlink: ${path}`,
        );
      }
    }
  }

  private async commit(input: z.infer<typeof GitCommitInputSchema>) {
    const { all, amend, files } = input;
    const { identity, coAuthor } = await this.props.getCommitAttribution();
    if (amend) {
      const refusal = await this.props.git.amendSafety();
      if (refusal !== undefined) throw new AmendRefusedError(refusal);
    }

    if (input.type === undefined || input.scope === undefined || input.description === undefined) {
      await this.props.git.stage(files);
      await this.props.git.commit({ amend: true, all, files, identity, coAuthor });
      const message = await this.props.git.getHeadMessage();
      return { sha: await this.props.git.getCommitSha(), message, amended: true };
    }

    const message = this.message({
      type: input.type,
      scope: input.scope,
      description: input.description,
      body: input.body,
      model: input.model,
      footers: input.footers,
      coAuthors: [...input.coAuthors, ...(coAuthor === undefined ? [] : [coAuthor])],
    });
    await this.props.git.stage(files);
    await this.props.git.commit({ message, all, amend, files, identity });
    return { sha: await this.props.git.getCommitSha(), message, amended: amend };
  }

  private async checkout(input: z.infer<typeof GitCheckoutInputSchema>) {
    const result = await this.props.git.startBranch(
      {
        type: input.type,
        scope: input.scope,
        ...(input.description === undefined ? {} : { description: input.description }),
      },
      input.from,
    );
    return { branch: result.branch, from: input.from ?? null, renamedFrom: result.renamedFrom };
  }

  private async push(input: z.infer<typeof GitPushInputSchema>): Promise<SignedPushResult> {
    const spec = {
      branch: await this.props.git.getCurrentBranch(),
      remote: input.remote,
      setUpstream: input.setUpstream,
      force: false,
    };
    const signedPusher = this.props.getSignedPusher();
    if (signedPusher !== undefined) {
      return signedPusher.push({ branch: spec.branch, remote: spec.remote, setUpstream: spec.setUpstream });
    }

    await this.props.git.push(spec);
    return {
      branch: spec.branch,
      remote: spec.remote,
      setUpstream: spec.setUpstream,
      head: await this.props.git.getCommitSha(),
      commits: [],
    };
  }

  private async merge(input: z.infer<typeof GitMergeInputSchema>) {
    if ((await this.props.git.getCurrentBranch()) === "HEAD") throw new DetachedHeadMergeError();

    if (input.ref === undefined) {
      await this.props.git.continueMerge(await this.props.getCommitAttribution());
      return {
        ref: null,
        sha: await this.props.git.getCommitSha(),
        fastForward: false,
        upToDate: false,
        continued: true,
      };
    }

    const result = await this.props.git.merge(input.ref, this.props.getCommitAttribution);
    return { ref: input.ref, sha: await this.props.git.getCommitSha(), ...result, continued: false };
  }

  private message(input: z.infer<typeof CommitMessageInputSchema>): string {
    return new DefaultCommitMessageBuilder({
      binPath: this.props.binPath,
      agentEnv: this.props.agentEnv,
    }).build(input);
  }
}
