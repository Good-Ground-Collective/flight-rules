import { z } from "zod";
export declare const GitIdentityEnvPropsSchema: z.ZodObject<{
    identity: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        email: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type GitIdentityEnvProps = z.input<typeof GitIdentityEnvPropsSchema>;
