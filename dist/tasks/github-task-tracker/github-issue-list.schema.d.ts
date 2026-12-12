import { z } from "zod";
/** One issue in a sub-issue, parent or dependency response, with the repository GitHub reports for it. */
export declare const IssueRefSchema: z.ZodPipe<z.ZodObject<{
    number: z.ZodNumber;
    repository_url: z.ZodString;
}, z.core.$strip>, z.ZodTransform<{
    number: number;
    repositoryUrl: string;
}, {
    number: number;
    repository_url: string;
}>>;
export declare const IssueRefListSchema: z.ZodArray<z.ZodPipe<z.ZodObject<{
    number: z.ZodNumber;
    repository_url: z.ZodString;
}, z.core.$strip>, z.ZodTransform<{
    number: number;
    repositoryUrl: string;
}, {
    number: number;
    repository_url: string;
}>>>;
export type IssueRef = z.infer<typeof IssueRefSchema>;
export type IssueListRoute = "GET /repos/{owner}/{repo}/issues/{issue_number}/sub_issues" | "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by" | "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocking";
export type IssueTarget = {
    owner: string;
    repo: string;
    issue_number: number;
};
export declare const issueListPageSize = 100;
