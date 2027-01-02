import { z } from "zod";

export const TokenFilePropsSchema = z.object({
  path: z.string().min(1),
});

export type TokenFileProps = z.input<typeof TokenFilePropsSchema>;
