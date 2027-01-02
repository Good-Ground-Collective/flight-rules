import { z } from "zod";
export declare const JiraCloudIdCheckPropsSchema: z.ZodObject<{
    host: z.ZodString;
    cloudId: z.ZodGUID;
    timeoutMs: z.ZodInt;
}, z.core.$strip>;
export type JiraCloudIdCheckProps = z.input<typeof JiraCloudIdCheckPropsSchema>;
/** A site's answer about itself. */
export declare const JiraTenantInfoSchema: z.ZodObject<{
    cloudId: z.ZodGUID;
}, z.core.$strip>;
