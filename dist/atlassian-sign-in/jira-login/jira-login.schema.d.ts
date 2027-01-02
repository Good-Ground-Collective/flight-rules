import { z } from "zod";
/** The sites a login covers, never none, with the one chosen at sign-in first. */
export declare const SignedInSitesSchema: z.ZodTuple<[z.ZodObject<{
    host: z.ZodString;
    cloudId: z.ZodGUID;
    name: z.ZodString;
}, z.core.$strip>], z.ZodObject<{
    host: z.ZodString;
    cloudId: z.ZodGUID;
    name: z.ZodString;
}, z.core.$strip>>;
/** A login as it is saved. The verifier is here only where there is no keychain to hold it. */
export declare const JiraLoginSchema: z.ZodObject<{
    service: z.ZodURL;
    login: z.ZodString;
    accessToken: z.ZodObject<{
        value: z.ZodString;
        expiresAt: z.ZodISODateTime;
        scope: z.ZodString;
    }, z.core.$strip>;
    sites: z.ZodTuple<[z.ZodObject<{
        host: z.ZodString;
        cloudId: z.ZodGUID;
        name: z.ZodString;
    }, z.core.$strip>], z.ZodObject<{
        host: z.ZodString;
        cloudId: z.ZodGUID;
        name: z.ZodString;
    }, z.core.$strip>>;
    signedInAt: z.ZodISODateTime;
    renewedAt: z.ZodISODateTime;
    refusedAt: z.ZodOptional<z.ZodISODateTime>;
    retryAt: z.ZodOptional<z.ZodISODateTime>;
    version: z.ZodLiteral<1>;
    id: z.ZodUUID;
    generation: z.ZodInt;
    verifier: z.ZodDiscriminatedUnion<[z.ZodObject<{
        keptIn: z.ZodLiteral<"keychain">;
    }, z.core.$strip>, z.ZodObject<{
        keptIn: z.ZodLiteral<"file">;
        value: z.ZodString;
    }, z.core.$strip>], "keptIn">;
}, z.core.$strip>;
/** What a sign-in has in hand, before it is decided where the verifier is kept. */
export declare const NewJiraLoginSchema: z.ZodObject<{
    service: z.ZodURL;
    login: z.ZodString;
    accessToken: z.ZodObject<{
        value: z.ZodString;
        expiresAt: z.ZodISODateTime;
        scope: z.ZodString;
    }, z.core.$strip>;
    sites: z.ZodTuple<[z.ZodObject<{
        host: z.ZodString;
        cloudId: z.ZodGUID;
        name: z.ZodString;
    }, z.core.$strip>], z.ZodObject<{
        host: z.ZodString;
        cloudId: z.ZodGUID;
        name: z.ZodString;
    }, z.core.$strip>>;
    signedInAt: z.ZodISODateTime;
    renewedAt: z.ZodISODateTime;
    refusedAt: z.ZodOptional<z.ZodISODateTime>;
    retryAt: z.ZodOptional<z.ZodISODateTime>;
    verifier: z.ZodString;
}, z.core.$strip>;
export declare const JiraLoginFileSchema: z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<unknown, string>>, z.ZodObject<{
    service: z.ZodURL;
    login: z.ZodString;
    accessToken: z.ZodObject<{
        value: z.ZodString;
        expiresAt: z.ZodISODateTime;
        scope: z.ZodString;
    }, z.core.$strip>;
    sites: z.ZodTuple<[z.ZodObject<{
        host: z.ZodString;
        cloudId: z.ZodGUID;
        name: z.ZodString;
    }, z.core.$strip>], z.ZodObject<{
        host: z.ZodString;
        cloudId: z.ZodGUID;
        name: z.ZodString;
    }, z.core.$strip>>;
    signedInAt: z.ZodISODateTime;
    renewedAt: z.ZodISODateTime;
    refusedAt: z.ZodOptional<z.ZodISODateTime>;
    retryAt: z.ZodOptional<z.ZodISODateTime>;
    version: z.ZodLiteral<1>;
    id: z.ZodUUID;
    generation: z.ZodInt;
    verifier: z.ZodDiscriminatedUnion<[z.ZodObject<{
        keptIn: z.ZodLiteral<"keychain">;
    }, z.core.$strip>, z.ZodObject<{
        keptIn: z.ZodLiteral<"file">;
        value: z.ZodString;
    }, z.core.$strip>], "keptIn">;
}, z.core.$strip>>;
export type JiraLogin = z.infer<typeof JiraLoginSchema>;
export type NewJiraLogin = z.input<typeof NewJiraLoginSchema>;
