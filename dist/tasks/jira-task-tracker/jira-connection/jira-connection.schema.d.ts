import { z } from "zod";
export declare const ApiTokenJiraConnectionSchema: z.ZodObject<{
    host: z.ZodString;
    email: z.ZodString;
    token: z.ZodString;
}, z.core.$strict>;
export declare const OAuthJiraConnectionSchema: z.ZodObject<{
    host: z.ZodString;
    cloudId: z.ZodGUID;
    accessToken: z.ZodCustom<(refused?: string) => Promise<string>, (refused?: string) => Promise<string>>;
    confluenceApproved: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
/**
 * Lets an object through only while it carries no access token. An object that does is an OAuth
 * sign-in, so an incomplete one is refused and never read as an API token.
 */
export declare const NoAccessTokenSchema: z.ZodObject<{
    accessToken: z.ZodOptional<z.ZodUndefined>;
}, z.core.$loose>;
/**
 * A connection read out of a wider object, where other keys are dropped. It is OAuth whenever there
 * is an access token, and an API token otherwise.
 */
export declare const JiraConnectionPropsSchema: z.ZodUnion<readonly [z.ZodObject<{
    host: z.ZodString;
    cloudId: z.ZodGUID;
    accessToken: z.ZodCustom<(refused?: string) => Promise<string>, (refused?: string) => Promise<string>>;
    confluenceApproved: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>, z.ZodPipe<z.ZodObject<{
    accessToken: z.ZodOptional<z.ZodUndefined>;
}, z.core.$loose>, z.ZodObject<{
    host: z.ZodString;
    email: z.ZodString;
    token: z.ZodString;
}, z.core.$strip>>]>;
export type ApiTokenJiraConnection = z.infer<typeof ApiTokenJiraConnectionSchema>;
export type OAuthJiraConnection = z.infer<typeof OAuthJiraConnectionSchema>;
/** How to reach a Jira site. */
export type JiraConnection = ApiTokenJiraConnection | OAuthJiraConnection;
