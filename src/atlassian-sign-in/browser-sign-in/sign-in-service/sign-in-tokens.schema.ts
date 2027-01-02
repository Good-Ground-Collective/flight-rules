import { z } from "zod";
import { HeaderSafeTokenSchema } from "../../../shared/header-safe-token/header-safe-token.schema.js";

/** What the service gives for a ticket, shaped as a login keeps it. */
export const SignInTokensSchema = z
  .object({
    accessToken: HeaderSafeTokenSchema,
    expiresAt: z.iso.datetime({ offset: true }).transform((time) => new Date(time).toISOString()),
    scope: z.string(),
    login: z.string().min(1),
  })
  .transform(({ accessToken, expiresAt, scope, login }) => ({
    accessToken: { value: accessToken, expiresAt, scope },
    login,
  }));

export type SignInTokens = z.output<typeof SignInTokensSchema>;
