import { z } from "zod";
export declare const AuthCommandPropsSchema: z.ZodObject<{
    home: z.ZodOptional<z.ZodString>;
    platform: z.ZodDefault<z.ZodCustom<NodeJS.Platform, NodeJS.Platform>>;
    securityPath: z.ZodOptional<z.ZodString>;
    serviceUrl: z.ZodDefault<z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>>;
    sitesUrl: z.ZodDefault<z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>>;
    waitMs: z.ZodDefault<z.ZodInt>;
    requestTimeoutMs: z.ZodDefault<z.ZodInt>;
    lockWaitMs: z.ZodDefault<z.ZodInt>;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    openPath: z.ZodDefault<z.ZodString>;
    input: z.ZodDefault<z.ZodCustom<NodeJS.ReadableStream & {
        isTTY?: boolean;
    }, NodeJS.ReadableStream & {
        isTTY?: boolean;
    }>>;
    output: z.ZodDefault<z.ZodCustom<NodeJS.WritableStream, NodeJS.WritableStream>>;
    errorOutput: z.ZodDefault<z.ZodCustom<NodeJS.WritableStream, NodeJS.WritableStream>>;
    configuredValues: z.ZodCustom<() => Record<string, unknown>, () => Record<string, unknown>>;
}, z.core.$strip>;
export type AuthCommandProps = z.input<typeof AuthCommandPropsSchema>;
export declare const LoginOptionsSchema: z.ZodObject<{
    site: z.ZodOptional<z.ZodString>;
    port: z.ZodOptional<z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<number, string>>, z.ZodInt>>;
    browser: z.ZodBoolean;
}, z.core.$strip>;
