import { z } from "zod";
import { JiraLoginSchema } from "../jira-login/jira-login.schema.js";
import { ServiceAddressSchema } from "../service-address.schema.js";

const defaultRetrySeconds = 30;

export const HttpSignInServicePropsSchema = z.object({ address: ServiceAddressSchema });

const { accessToken, login } = JiraLoginSchema.shape;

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
