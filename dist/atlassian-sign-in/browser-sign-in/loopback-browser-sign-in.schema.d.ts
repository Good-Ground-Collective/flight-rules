import { z } from "zod";
export declare const LoopbackBrowserSignInPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    home: z.ZodOptional<z.ZodString>;
    platform: z.ZodDefault<z.ZodCustom<NodeJS.Platform, NodeJS.Platform>>;
    securityPath: z.ZodOptional<z.ZodString>;
    serviceUrl: z.ZodDefault<z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>>;
    sitesUrl: z.ZodDefault<z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>>;
    waitMs: z.ZodDefault<z.ZodInt>;
    requestTimeoutMs: z.ZodDefault<z.ZodInt>;
    lockWaitMs: z.ZodDefault<z.ZodInt>;
}, z.core.$strip>;
export type LoopbackBrowserSignInProps = z.input<typeof LoopbackBrowserSignInPropsSchema>;
