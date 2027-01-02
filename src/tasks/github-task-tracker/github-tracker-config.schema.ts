import { z } from "zod";

export const GitHubTrackerConfigSchema = z.object({
  token: z
    .union([
      z.string(),
      z.custom<() => Promise<string>>((value) => typeof value === "function"),
    ])
    .describe("A token, or a callback returning the token to use, called each time a request is made"),
  evictToken: z
    .custom<() => void>((value) => typeof value === "function")
    .optional()
    .describe("Drops the token held by the callback after the tracker answers 401, before the retry calls it again"),
  signIn: z
    .enum(["token", "gh-login"])
    .default("token")
    .describe("Where the token comes from, which decides how a missing scope is to be added"),
  owner: z.string().min(1).describe("Account or organization that owns the tracker repository"),
  repo: z.string().min(1).describe("Name of the tracker repository"),
  baseUrl: z.url({ protocol: /^https?$/ }).optional().describe("GitHub API root; defaults to api.github.com"),
});
