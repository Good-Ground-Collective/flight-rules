import { z } from "zod";

export const TokenRequestHookPropsSchema = z.object({
  token: z
    .custom<() => Promise<string>>((value) => typeof value === "function")
    .describe("Returns the token, called each time a request is signed"),
  evictToken: z
    .custom<() => void>((value) => typeof value === "function")
    .optional()
    .describe("Drops the held token after a 401, before the retry asks for one again"),
});
