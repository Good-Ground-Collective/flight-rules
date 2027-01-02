import { z } from "zod";
export declare const ApiTokenJiraConnectionSchema: z.ZodObject<{
    host: z.ZodString;
    email: z.ZodString;
    token: z.ZodString;
}, z.core.$strict>;
/** How to reach a Jira site. */
export type JiraConnection = z.infer<typeof ApiTokenJiraConnectionSchema>;
