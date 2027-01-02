import { z } from "zod";
export declare const TimeLimitPropsSchema: z.ZodObject<{
    timeoutMs: z.ZodInt;
    expiryMessage: z.ZodString;
}, z.core.$strip>;
export type TimeLimitProps = z.input<typeof TimeLimitPropsSchema>;
