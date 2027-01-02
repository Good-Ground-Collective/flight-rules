import { z } from "zod";
export declare const EnvJiraAccessTokenSourcePropsSchema: z.ZodObject<{
    token: z.ZodString;
}, z.core.$strip>;
export type EnvJiraAccessTokenSourceProps = z.input<typeof EnvJiraAccessTokenSourcePropsSchema>;
