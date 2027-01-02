import { z } from "zod";
import { ProcessKeychainToolPropsSchema } from "./keychain-tool/process-keychain-tool.schema.js";

export const MacSecurityKeychainPropsSchema = ProcessKeychainToolPropsSchema.pick({ env: true, timeoutMs: true }).extend({
  securityPath: z.string().min(1).default("/usr/bin/security"),
});

export type MacSecurityKeychainProps = z.input<typeof MacSecurityKeychainPropsSchema>;
