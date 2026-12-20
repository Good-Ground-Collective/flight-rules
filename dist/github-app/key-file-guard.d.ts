import { z } from "zod";
declare const KeyFileGuardPropsSchema: z.ZodObject<{
    home: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export type KeyFileGuardProps = z.input<typeof KeyFileGuardPropsSchema>;
/** Reads the app's private key, refusing a file other users could read. */
export declare class KeyFileGuard {
    private readonly home;
    constructor(props?: KeyFileGuardProps);
    read(path: string): string;
    private resolveHomePath;
}
export {};
