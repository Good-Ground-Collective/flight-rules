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
