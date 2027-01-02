import { z } from "zod";
/**
 * An address that may be told secrets: over https, or on this computer's own loopback address.
 * Trailing slashes are dropped.
 */
export declare const ServiceAddressSchema: z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>;
