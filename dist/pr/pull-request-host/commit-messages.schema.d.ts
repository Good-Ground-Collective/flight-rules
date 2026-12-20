import { z } from 'zod';
/** The `gh api --paginate --slurp` payload of a pull request's commits: one array of commit records per page. */
export declare const GhCommitMessagesSchema: z.ZodArray<z.ZodArray<z.ZodObject<{
    commit: z.ZodObject<{
        message: z.ZodString;
    }, z.core.$strip>;
}, z.core.$strip>>>;
