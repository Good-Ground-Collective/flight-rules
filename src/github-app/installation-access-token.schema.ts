import { z } from "zod";

export const InstallationSchema = z.object({ id: z.number().int() });

export const MintResponseSchema = z
  .object({
    token: z.string().min(1),
    expires_at: z.string().min(1),
    permissions: z.record(z.string(), z.string()).default({}),
  })
  .transform((data) => ({ token: data.token, expiresAt: data.expires_at, permissions: data.permissions }));
