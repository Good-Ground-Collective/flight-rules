import { z } from "zod";

/**
 * An address that may be told secrets: over https, or on this computer's own loopback address.
 * Trailing slashes are dropped.
 */
export const ServiceAddressSchema = z
  .url({ abort: true })
  .refine((address) => {
    const { protocol, hostname } = new URL(address);
    return protocol === "https:" || (protocol === "http:" && hostname === "127.0.0.1");
  }, "the address must use https")
  .transform((address) => address.replace(/\/+$/, ""));
