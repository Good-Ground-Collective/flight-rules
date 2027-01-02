import { z } from "zod";

/** An address that may be told secrets: over https, or on this computer's own loopback address. */
export const ServiceAddressSchema = z.url().refine((address) => {
  const { protocol, hostname } = new URL(address);
  return protocol === "https:" || (protocol === "http:" && hostname === "127.0.0.1");
}, "the address must use https");
