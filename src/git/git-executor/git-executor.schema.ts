import { z } from "zod";
import { CommitAttributionSchema } from "./commit-attribution.schema.js";

export type ExecFileFn = (
  file: string,
  args: readonly string[],
  options?: { cwd?: string; env?: NodeJS.ProcessEnv },
) => Promise<{ stdout: string; stderr: string }>;

export const NodeGitExecutorPropsSchema = z.object({
  cwd: z.string().min(1).optional(),
  env: z.record(z.string(), z.string().optional()).default(() => ({ ...process.env })),
  execFile: z.custom<ExecFileFn>((value) => typeof value === "function").optional(),
});

export const PushSpecSchema = z.object({
  branch: z
    .string()
    .min(1, "branch is required")
    .refine((branch) => branch !== "HEAD", {
      message: "cannot push from a detached HEAD — check out a branch first",
    })
    .describe("A detached HEAD makes rev-parse --abbrev-ref yield the literal HEAD, which would push a ref rather than a branch"),
  remote: z.string().min(1).default("origin"),
  setUpstream: z
    .boolean()
    .default(true)
    .describe("Defaults true to match the CLI's --no-set-upstream, so a programmatic push tracks the branch too"),
  force: z.boolean().default(false).describe("Overwrite the remote branch with --force-with-lease, which refuses when the remote holds commits the local clone has not fetched"),
});

export type PushSpec = z.input<typeof PushSpecSchema>;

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
