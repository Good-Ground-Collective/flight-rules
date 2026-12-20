import { z } from "zod";

export const GitIdentitySchema = z.object({ name: z.string(), email: z.string() });
export type GitIdentity = z.infer<typeof GitIdentitySchema>;
