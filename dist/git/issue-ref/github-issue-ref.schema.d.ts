import { z } from "zod";
export declare const GitHubIssueRefCodecPropsSchema: z.ZodObject<{
    owner: z.ZodString;
    repo: z.ZodString;
}, z.core.$strip>;
export type GitHubIssueRefCodecProps = z.infer<typeof GitHubIssueRefCodecPropsSchema>;
export declare const GitHubIssueIdSchema: z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<{
    owner: string | undefined;
    repo: string | undefined;
    number: number;
}, string>>, z.ZodObject<{
    owner: z.ZodUnion<[z.ZodString, z.ZodUndefined]>;
    repo: z.ZodUnion<[z.ZodString, z.ZodUndefined]>;
    number: z.ZodNumber;
}, z.core.$strip>>;
export declare const RepositoryUrlSchema: z.ZodPipe<z.ZodString, z.ZodTransform<{
    owner: string;
    repo: string;
}, string>>;
export declare const GitHubIssueRefSchema: z.ZodObject<{
    owner: z.ZodString;
    repo: z.ZodString;
    number: z.ZodNumber;
}, z.core.$strip>;
export type GitHubIssueRef = z.infer<typeof GitHubIssueRefSchema>;
