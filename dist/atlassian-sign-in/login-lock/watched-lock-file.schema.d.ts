import { z } from "zod";
export declare const WatchedLockFilePropsSchema: z.ZodObject<{
    path: z.ZodString;
    confirmMs: z.ZodInt;
    staleMs: z.ZodInt;
}, z.core.$strip>;
export type WatchedLockFileProps = z.input<typeof WatchedLockFilePropsSchema>;
