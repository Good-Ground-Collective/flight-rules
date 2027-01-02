import { z } from "zod";
export declare const MacSecurityKeychainPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    securityPath: z.ZodDefault<z.ZodString>;
    timeoutMs: z.ZodDefault<z.ZodInt>;
}, z.core.$strip>;
export type MacSecurityKeychainProps = z.input<typeof MacSecurityKeychainPropsSchema>;
