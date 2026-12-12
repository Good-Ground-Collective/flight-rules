import { z } from "zod";

export const GitHubIssueRefCodecPropsSchema = z.object({
  owner: z.string().min(1).describe("Owner of the configured repository"),
  repo: z.string().min(1).describe("Name of the configured repository"),
});

export type GitHubIssueRefCodecProps = z.infer<typeof GitHubIssueRefCodecPropsSchema>;

/** A GitHub account name: alphanumerics and single hyphens inside, at most 39 characters. */
const OwnerNameSchema = z
  .string()
  .max(39)
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/);

/** A GitHub repository name: word characters, dots and hyphens, never `.` or `..`. */
const RepoNameSchema = z
  .string()
  .max(100)
  .regex(/^[\w.-]+$/)
  .refine((name) => name !== "." && name !== "..");

export const GitHubIssueIdSchema = z
  .string()
  .trim()
  .transform((id) => {
    const match = /^(?:(?:([^/#]+)\/([^/#]+))?#|)(\d+)$/.exec(id);
    return { owner: match?.[1], repo: match?.[2], number: Number(match?.[3]) };
  })
  .pipe(
    z.object({
      owner: OwnerNameSchema.or(z.undefined()),
      repo: RepoNameSchema.or(z.undefined()),
      number: z.number().int(),
    }),
  )
  .describe("An issue id written as n, #n or owner/repo#n");

export const RepositoryUrlSchema = z
  .string()
  .regex(/\/repos\/[^/]+\/[^/]+\/?$/)
  .transform((url) => {
    const [owner = "", repo = ""] = url.replace(/\/$/, "").split("/").slice(-2);
    return { owner, repo };
  })
  .describe("REST repository_url, https://api.github.com/repos/<owner>/<repo>");

export const GitHubIssueRefSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  number: z.number(),
});

export type GitHubIssueRef = z.infer<typeof GitHubIssueRefSchema>;
