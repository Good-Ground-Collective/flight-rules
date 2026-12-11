import { z } from "zod";

/** One issue in a sub-issue, parent or dependency response, with the repository GitHub reports for it. */
export const IssueRefSchema = z
  .object({
    number: z.number(),
    repository_url: z.string(),
  })
  .transform((ref) => ({ number: ref.number, repositoryUrl: ref.repository_url }));

export const IssueRefListSchema = z.array(IssueRefSchema);

export type IssueRef = z.infer<typeof IssueRefSchema>;

export type IssueListRoute =
  | "GET /repos/{owner}/{repo}/issues/{issue_number}/sub_issues"
  | "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by"
  | "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocking";

export type IssueTarget = { owner: string; repo: string; issue_number: number };

export const issueListPageSize = 100;
