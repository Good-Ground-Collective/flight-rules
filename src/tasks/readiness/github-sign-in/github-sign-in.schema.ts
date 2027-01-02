import { z } from "zod";
import type { GitHubLogin } from "../../../github-login/github-login.js";

export const GitHubSignInPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).describe("The live environment record the caller supplies"),
  githubLogin: z
    .custom<GitHubLogin>((value) => typeof value === "object" && value !== null)
    .optional()
    .describe("The gh login; omitted when the caller must not use it"),
  appLogin: z.string().min(1).optional().describe("The GitHub App's bot login, when commands act as the app"),
});

export type GitHubSignInProps = z.input<typeof GitHubSignInPropsSchema>;
