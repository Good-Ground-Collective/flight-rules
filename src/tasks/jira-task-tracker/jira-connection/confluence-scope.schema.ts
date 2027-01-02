import { z } from "zod";

/** The Atlassian scopes that let a sign-in use Confluence; holding any one of them counts as Confluence approved. */
export const ConfluenceScopeSchema = z.enum([
  "read:page:confluence",
  "write:page:confluence",
  "read:space:confluence",
  "read:comment:confluence",
  "write:comment:confluence",
  "read:attachment:confluence",
  "write:attachment:confluence",
  "read:content-details:confluence",
]);

/** Whether a sign-in's scopes, listed or space-separated, have Confluence approved. */
export const ConfluenceApprovalSchema = z.preprocess(
  (scopes) => (typeof scopes === "string" ? scopes.split(" ") : scopes),
  z.array(z.string()).transform((scopes) => scopes.some((scope) => ConfluenceScopeSchema.safeParse(scope).success)),
);
