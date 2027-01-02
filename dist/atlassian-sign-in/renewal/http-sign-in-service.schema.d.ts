import { z } from "zod";
/**
 * Where a login may be sent: over https, or to this computer's loopback address. Trailing slashes
 * are dropped.
 */
export declare const SignInServiceAddressSchema: z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>;
export declare const HttpSignInServicePropsSchema: z.ZodObject<{
    address: z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>;
}, z.core.$strip>;
export declare const RenewedLoginSchema: z.ZodObject<{
    accessToken: z.ZodString;
    expiresAt: z.ZodISODateTime;
    scope: z.ZodString;
    login: z.ZodString;
}, z.core.$strip>;
/** The `Retry-After` header in seconds; anything else, or more than a day, counts as the default. */
export declare const RetryAfterSecondsSchema: z.ZodCatch<z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<number, string>>, z.ZodNumber>>;
export type HttpSignInServiceProps = z.input<typeof HttpSignInServicePropsSchema>;
export type RenewedLogin = z.infer<typeof RenewedLoginSchema>;
