import { z } from "zod";

export const GitHubTrackerConfigSchema = z.object({
  token: z
    .union([
      z.string(),
      z.custom<() => Promise<string>>((value) => typeof value === "function"),
    ])
    .describe("A personal access token, or a callback returning the acting app's installation token each time a request is made"),
  evictToken: z
    .custom<() => void>((value) => typeof value === "function")
    .optional()
    .describe("Drops the cached installation token after the tracker answers 401, so the retry asks for a fresh one"),
  owner: z.string().min(1).describe("Account or organization that owns the tracker repository"),
  repo: z.string().min(1).describe("Name of the tracker repository"),
  baseUrl: z.url({ protocol: /^https?$/ }).optional().describe("GitHub API root, set only for GitHub Enterprise or a local test server"),
});
