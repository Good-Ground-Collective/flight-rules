import { z } from "zod";
export declare const UnsentAttachmentSchema: z.ZodObject<{
    attachment: z.ZodString;
    reason: z.ZodString;
}, z.core.$strict>;
