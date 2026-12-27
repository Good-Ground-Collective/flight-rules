/** Reads a stored sandbox value, mapping anything missing or unknown to `undefined` so one bad body never fails a read. */
export declare const StoredSandboxSchema: import("zod").ZodCatch<import("zod").ZodOptional<import("zod").ZodEnum<{
    host: "host";
    container: "container";
}>>>;
