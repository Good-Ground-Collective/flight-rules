import { z } from "zod";

export const WatchedLockFilePropsSchema = z.object({
  path: z.string().min(1),
  confirmMs: z.int().positive().describe("How long a file dated far from now must stay unchanged"),
  staleMs: z.int().positive().describe("How long any other file must stay unchanged, and how far counts as far"),
});

export type WatchedLockFileProps = z.input<typeof WatchedLockFilePropsSchema>;
