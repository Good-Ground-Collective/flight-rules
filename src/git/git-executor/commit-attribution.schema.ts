import { z } from "zod";
import { CoAuthorSchema } from "../commit-message-builder/commit-message.schema.js";
import { GitIdentitySchema } from "../git-identity/git-identity.schema.js";

/** Who a commit is made as and which co-author it credits, each only when set. */
export const CommitAttributionSchema = z.object({
  identity: GitIdentitySchema.optional().describe("Author and committer of the commit; git config decides when it is absent"),
  coAuthor: CoAuthorSchema.optional().describe('A "Name <email>" credited with a Co-authored-by trailer'),
});

export type CommitAttribution = z.infer<typeof CommitAttributionSchema>;
