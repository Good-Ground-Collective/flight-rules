import { z } from "zod";
export declare const ProcessKeychainToolPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    path: z.ZodString;
    name: z.ZodEnum<{
        "the security tool": "the security tool";
        "secret-tool": "secret-tool";
    }>;
    timeoutMs: z.ZodDefault<z.ZodInt>;
    stderr: z.ZodEnum<{
        ignored: "ignored";
        noted: "noted";
    }>;
}, z.core.$strip>;
export type ProcessKeychainToolProps = z.input<typeof ProcessKeychainToolPropsSchema>;
