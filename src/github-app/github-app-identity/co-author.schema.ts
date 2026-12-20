import { z } from "zod";

export const CoAuthorSchema = z.object({ name: z.string(), email: z.string() });
export type CoAuthor = z.infer<typeof CoAuthorSchema>;
