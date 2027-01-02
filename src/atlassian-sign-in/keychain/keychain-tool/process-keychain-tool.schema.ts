import { z } from "zod";
import { keychainToolNames } from "./keychain-tool.js";

export const ProcessKeychainToolPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).describe("The environment the keychain's tool is run with"),
  path: z.string().min(1).describe("The tool to run"),
  name: z.enum(keychainToolNames).describe("What messages call the tool"),
  timeoutMs: z
    .int()
    .positive()
    .max(2500)
    .default(2500)
    .describe("How long one keychain operation may take, kept under three seconds"),
  stderr: z.enum(["ignored", "noted"]).describe("Whether it matters that the tool wrote to standard error"),
});

export type ProcessKeychainToolProps = z.input<typeof ProcessKeychainToolPropsSchema>;
