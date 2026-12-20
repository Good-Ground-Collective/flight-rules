import { z } from "zod";
import type { GitHubAppIdentity } from "../../github-app/github-app-identity/github-app-identity.js";

export const GitDataSignedPusherPropsSchema = z.object({
  cwd: z.string().min(1),
  env: z.record(z.string(), z.string().optional()).default(() => ({ ...process.env })).describe("The environment git runs with"),
  app: z.custom<GitHubAppIdentity>((value) => typeof value === "object" && value !== null).describe("The app whose installation token pushes and whose bot identity must have authored every commit"),
});

export type GitDataSignedPusherProps = z.input<typeof GitDataSignedPusherPropsSchema>;
