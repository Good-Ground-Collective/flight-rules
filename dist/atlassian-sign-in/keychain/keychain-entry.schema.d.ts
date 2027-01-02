import { z } from "zod";
/** What marks an entry's value, so a value of another shape is never taken for a verifier. */
export declare const keychainEntryPrefix = "fr1.";
export declare const KeychainEntrySchema: z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<string, string>>, z.ZodString>;
