import { z } from "zod";
export declare const FileJiraAccessTokenSourcePropsSchema: z.ZodObject<{
    tokenFile: z.ZodString;
}, z.core.$strip>;
export type FileJiraAccessTokenSourceProps = z.input<typeof FileJiraAccessTokenSourcePropsSchema>;
