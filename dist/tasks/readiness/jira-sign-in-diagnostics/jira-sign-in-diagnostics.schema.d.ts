import { z } from "zod";
export declare const JiraSignInDiagnosticsPropsSchema: z.ZodObject<{
    connection: z.ZodUnion<readonly [z.ZodObject<{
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
    savedLogin: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type JiraSignInDiagnosticsProps = z.input<typeof JiraSignInDiagnosticsPropsSchema>;
