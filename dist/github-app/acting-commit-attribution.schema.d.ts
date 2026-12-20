import { z } from "zod";
import type { ActingIdentity } from "./acting-identity.schema.js";
export declare const ActingCommitAttributionPropsSchema: z.ZodObject<{
    getIdentity: z.ZodCustom<() => ActingIdentity, () => ActingIdentity>;
}, z.core.$strip>;
export type ActingCommitAttributionProps = z.input<typeof ActingCommitAttributionPropsSchema>;
