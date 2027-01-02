import { z } from "zod";

export const FileLoginLockPropsSchema = z
  .object({
    loginPath: z.string().min(1).describe("The login file; the lock is made beside it"),
    refreshMs: z.int().positive().default(1000).describe("How often a holder changes the lock's time"),
    confirmMs: z.int().positive().default(5000).describe("How long a lock dated far from now is watched"),
    staleMs: z.int().positive().default(20_000).describe("How long any other lock is watched before it is broken"),
    pollMs: z.int().positive().default(100).describe("The shortest pause between tries; jitter can double it"),
  })
  .refine((props) => props.confirmMs >= 3 * props.refreshMs && props.staleMs >= props.confirmMs, {
    message: "a lock must be watched for several refreshes, and a recent one no less than an old one",
  })
  .refine((props) => props.confirmMs > 4 * props.pollMs, {
    message: "tries must come close enough together for a lock to stay watched",
  });

export type FileLoginLockProps = z.input<typeof FileLoginLockPropsSchema>;
