import { z } from "zod";

export const GitHubIssueRefCodecPropsSchema = z.object({
  owner: z.string().min(1).describe("Owner of the configured repository"),
  repo: z.string().min(1).describe("Name of the configured repository"),
});

export type GitHubIssueRefCodecProps = z.infer<typeof GitHubIssueRefCodecPropsSchema>;

export const GitHubIssueIdSchema = z
  .string()
  .trim()
  .regex(/^(?:[\w.-]+\/[\w.-]+#|#)?\d+$/)
  .transform((id) => {
    const [repository = "", number = ""] = id.replace(/^#/, "").split("#");
    const [owner, repo] = number === "" ? [] : repository.split("/");
    return { owner, repo, number: Number(number === "" ? repository : number) };
  })
  .describe("An issue id written as n, #n or owner/repo#n");

export const RepositoryUrlSchema = z
  .string()
  .regex(/\/repos\/[^/]+\/[^/]+\/?$/)
  .transform((url) => {
    const [owner = "", repo = ""] = url.replace(/\/$/, "").split("/").slice(-2);
    return { owner, repo };
  })
  .describe("REST repository_url, https://api.github.com/repos/<owner>/<repo>");

export interface GitHubIssueRef {
  owner: string;
  repo: string;
  number: number;
}
