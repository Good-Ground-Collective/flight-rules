import { z } from "zod";
import { ServiceAddressSchema } from "../../service-address.schema.js";

export const HttpSignInServicePropsSchema = z.object({
  serviceUrl: ServiceAddressSchema,
  timeoutMs: z.int().positive().max(60_000).describe("How long the exchange is waited for"),
});

export type HttpSignInServiceProps = z.input<typeof HttpSignInServicePropsSchema>;

/** The seconds a `Retry-After` header gives. */
export const RetryAfterSecondsSchema = z.string().regex(/^\d+$/).transform(Number);
