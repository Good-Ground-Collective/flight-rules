import { z } from "zod";
export declare const FileLoginLockPropsSchema: z.ZodObject<{
    loginPath: z.ZodString;
    refreshMs: z.ZodDefault<z.ZodInt>;
    confirmMs: z.ZodDefault<z.ZodInt>;
    staleMs: z.ZodDefault<z.ZodInt>;
    pollMs: z.ZodDefault<z.ZodInt>;
}, z.core.$strip>;
export type FileLoginLockProps = z.input<typeof FileLoginLockPropsSchema>;
