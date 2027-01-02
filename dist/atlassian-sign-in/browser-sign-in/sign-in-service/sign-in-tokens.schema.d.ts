import { z } from "zod";
/** What the service gives for a ticket, shaped as a login keeps it. */
export declare const SignInTokensSchema: z.ZodPipe<z.ZodObject<{
    accessToken: z.ZodString;
    expiresAt: z.ZodPipe<z.ZodISODateTime, z.ZodTransform<string, string>>;
    scope: z.ZodString;
    login: z.ZodString;
}, z.core.$strip>, z.ZodTransform<{
    accessToken: {
        value: string;
        expiresAt: string;
        scope: string;
    };
    login: string;
}, {
    accessToken: string;
    expiresAt: string;
    scope: string;
    login: string;
}>>;
export type SignInTokens = z.output<typeof SignInTokensSchema>;
