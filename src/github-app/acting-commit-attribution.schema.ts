import { z } from "zod";
import type { ActingIdentity } from "./acting-identity.schema.js";

export const ActingCommitAttributionPropsSchema = z.object({
  getIdentity: z
    .custom<() => ActingIdentity>((value) => typeof value === "function")
    .describe("Reads who the command acts as when a commit is made, since the CLI parses --as after building its operations"),
});

export type ActingCommitAttributionProps = z.input<typeof ActingCommitAttributionPropsSchema>;
