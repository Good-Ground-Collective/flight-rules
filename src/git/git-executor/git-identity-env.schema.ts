import { z } from "zod";
import { GitIdentitySchema } from "../git-identity/git-identity.schema.js";

export const GitIdentityEnvPropsSchema = z.object({
  identity: GitIdentitySchema.optional().describe("Who the git call authors and commits as; git config decides when it is absent"),
});

export type GitIdentityEnvProps = z.input<typeof GitIdentityEnvPropsSchema>;
