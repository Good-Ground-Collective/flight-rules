import { z } from "zod";

export const MacSecurityKeychainPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).describe("The environment the security tool is run with"),
  securityPath: z.string().min(1).default("/usr/bin/security"),
  timeoutMs: z
    .int()
    .positive()
    .max(2500)
    .default(2500)
    .describe("How long one keychain operation may take, kept under three seconds"),
});

export type MacSecurityKeychainProps = z.input<typeof MacSecurityKeychainPropsSchema>;
