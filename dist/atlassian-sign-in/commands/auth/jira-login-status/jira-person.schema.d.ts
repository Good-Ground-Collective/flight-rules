import { z } from "zod";
/** Jira's `myself`, as the one line that names the person. */
export declare const JiraPersonSchema: z.ZodPipe<z.ZodObject<{
    displayName: z.ZodPipe<z.ZodString, z.ZodTransform<string, string>>;
    emailAddress: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<string, string>>>;
}, z.core.$strip>, z.ZodTransform<string, {
    displayName: string;
    emailAddress?: string | undefined;
}>>;
