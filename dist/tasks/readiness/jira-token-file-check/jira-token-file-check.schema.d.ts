import { z } from "zod";
export declare const JiraTokenFileCheckPropsSchema: z.ZodObject<{
    tokenFile: z.ZodString;
}, z.core.$strip>;
export type JiraTokenFileCheckProps = z.input<typeof JiraTokenFileCheckPropsSchema>;
