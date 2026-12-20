import { z } from "zod";

export const ProcessGitCommitReaderPropsSchema = z.object({
  cwd: z.string().min(1),
  env: z.record(z.string(), z.string().optional()).describe("The environment git runs with, so an isolated config or repository selection holds"),
});

export type ProcessGitCommitReaderProps = z.input<typeof ProcessGitCommitReaderPropsSchema>;
