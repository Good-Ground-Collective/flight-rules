import { z } from "zod";
export declare const FileJiraLoginStorePropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    home: z.ZodOptional<z.ZodString>;
    platform: z.ZodDefault<z.ZodCustom<NodeJS.Platform, NodeJS.Platform>>;
    securityPath: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type FileJiraLoginStoreProps = z.input<typeof FileJiraLoginStorePropsSchema>;
