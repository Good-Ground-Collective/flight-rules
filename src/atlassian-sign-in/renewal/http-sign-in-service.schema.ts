import { z } from "zod";
import { JiraLoginSchema } from "../jira-login/jira-login.schema.js";

const defaultRetrySeconds = 30;

/**
 * Where a login may be sent: over https, or to this computer's loopback address. Trailing slashes
 * are dropped.
 */
export const SignInServiceAddressSchema = z
  .url({ abort: true })
  .refine((address) => {
    const { protocol, hostname } = new URL(address);
    return protocol === "https:" || (protocol === "http:" && hostname === "127.0.0.1");
  })
  .transform((address) => address.replace(/\/+$/, ""));

export const HttpSignInServicePropsSchema = z.object({ address: SignInServiceAddressSchema });

const { accessToken, login } = JiraLoginSchema.shape;

/** The body of a successful renewal. */
export const RenewedLoginSchema = z.object({
  accessToken: accessToken.shape.value,
  expiresAt: accessToken.shape.expiresAt,
  scope: accessToken.shape.scope,
  login,
});

/** The `Retry-After` header in seconds; anything else, or more than a day, counts as the default. */
export const RetryAfterSecondsSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().max(86_400))
  .catch(defaultRetrySeconds);

export type HttpSignInServiceProps = z.input<typeof HttpSignInServicePropsSchema>;
export type RenewedLogin = z.infer<typeof RenewedLoginSchema>;
