import { z } from "zod";
import type { SignInParty } from "../browser-sign-in-errors.js";
export declare const TimedJsonRequestPropsSchema: z.ZodObject<{
    party: z.ZodCustom<SignInParty, SignInParty>;
    timeoutMs: z.ZodInt;
}, z.core.$strip>;
export type TimedJsonRequestProps = z.input<typeof TimedJsonRequestPropsSchema>;
/** A body that is not JSON reads as `undefined`, which no expected shape accepts. */
export declare const JsonBodySchema: z.ZodPipe<z.ZodString, z.ZodTransform<unknown, string>>;
