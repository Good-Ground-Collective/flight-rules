import { z } from "zod";
export declare const SecretToolKeychainPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    timeoutMs: z.ZodDefault<z.ZodInt>;
    secretToolPath: z.ZodString;
}, z.core.$strip>;
export type SecretToolKeychainProps = z.input<typeof SecretToolKeychainPropsSchema>;
