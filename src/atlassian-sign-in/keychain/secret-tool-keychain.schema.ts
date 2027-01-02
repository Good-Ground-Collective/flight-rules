import { z } from "zod";
import { ProcessKeychainToolPropsSchema } from "./keychain-tool/process-keychain-tool.schema.js";

export const SecretToolKeychainPropsSchema = ProcessKeychainToolPropsSchema.pick({ env: true, timeoutMs: true }).extend({
  secretToolPath: z.string().min(1).describe("Where secret-tool is"),
});

export type SecretToolKeychainProps = z.input<typeof SecretToolKeychainPropsSchema>;
