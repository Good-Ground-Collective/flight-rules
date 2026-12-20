import { z } from "zod";

export const CachedInstallationTokenSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string().min(1),
  permissions: z.record(z.string(), z.string()).default({}),
});
export type CachedInstallationToken = z.infer<typeof CachedInstallationTokenSchema>;
