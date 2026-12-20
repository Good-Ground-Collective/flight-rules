import { z } from "zod";

/** What `whoami` reports: the login, kind and id a command acts as. */
export const WhoamiResultSchema = z.strictObject({
  login: z.string().min(1),
  kind: z.enum(["app", "user"]),
  id: z.number().int().positive(),
});

export type WhoamiResult = z.infer<typeof WhoamiResultSchema>;
