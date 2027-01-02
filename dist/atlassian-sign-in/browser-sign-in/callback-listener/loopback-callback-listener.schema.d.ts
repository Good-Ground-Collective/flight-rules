import { z } from "zod";
export declare const LoopbackCallbackListenerPropsSchema: z.ZodObject<{
    state: z.ZodString;
}, z.core.$strip>;
export type LoopbackCallbackListenerProps = z.input<typeof LoopbackCallbackListenerPropsSchema>;
