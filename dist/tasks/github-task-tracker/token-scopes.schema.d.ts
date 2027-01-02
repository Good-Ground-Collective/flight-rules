import { z } from "zod";
/** The scopes listed in GitHub's `x-oauth-scopes` response header. */
export declare const TokenScopesSchema: z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>;
