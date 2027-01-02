import { z } from "zod";
import { HeaderSafeTokenSchema } from "../shared/header-safe-token/header-safe-token.schema.js";

/** What `gh auth token` prints: one token, with nothing but whitespace around it. */
export const GhTokenOutputSchema = z.string().trim().pipe(HeaderSafeTokenSchema);
