import { z } from "zod";

export const FileJiraLoginStorePropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).describe("The environment, which can move the flight-rules home"),
  home: z.string().min(1).optional().describe("The user's home directory; defaults to the system's"),
  platform: z
    .custom<NodeJS.Platform>((value) => typeof value === "string")
    .default(() => process.platform)
    .describe("Decides whether there is a keychain"),
  securityPath: z.string().min(1).optional().describe("The macOS security tool; defaults to /usr/bin/security"),
});

export type FileJiraLoginStoreProps = z.input<typeof FileJiraLoginStorePropsSchema>;
