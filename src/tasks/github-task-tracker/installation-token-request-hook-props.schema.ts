import { z } from "zod";

export const InstallationTokenRequestHookPropsSchema = z.object({
  token: z
    .custom<() => Promise<string>>((value) => typeof value === "function")
    .describe("Returns the installation token, called each time a request is signed"),
  evictToken: z
    .custom<() => void>((value) => typeof value === "function")
    .optional()
    .describe("Drops the cached installation token after a 401 so the retry asks for a fresh one"),
});
