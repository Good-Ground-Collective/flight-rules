import { z } from "zod";
export declare const HttpSignInServicePropsSchema: z.ZodObject<{
    serviceUrl: z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>;
    timeoutMs: z.ZodInt;
}, z.core.$strip>;
export type HttpSignInServiceProps = z.input<typeof HttpSignInServicePropsSchema>;
/** The seconds a `Retry-After` header gives. */
export declare const RetryAfterSecondsSchema: z.ZodPipe<z.ZodString, z.ZodTransform<number, string>>;
