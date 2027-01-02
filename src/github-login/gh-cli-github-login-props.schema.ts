import { z } from "zod";
import type { ExecFileFn } from "../pr/pull-request-host/exec-file.js";

export const GhCliGitHubLoginPropsSchema = z.object({
  cwd: z.string().min(1).optional().describe("Directory gh runs in; defaults to process.cwd()"),
  env: z
    .record(z.string(), z.string().optional())
    .optional()
    .describe("Live environment record; defaults to process.env"),
  execFileFn: z
    .custom<ExecFileFn>((value) => typeof value === "function")
    .optional()
    .describe("Runs gh; the default gives it the environment without GH_TOKEN and GITHUB_TOKEN"),
});

export type GhCliGitHubLoginProps = z.input<typeof GhCliGitHubLoginPropsSchema>;
