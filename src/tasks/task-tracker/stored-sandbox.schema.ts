import { SandboxSchema } from "./sandbox.schema.js";

/** Reads a stored sandbox value, mapping anything missing or unknown to `undefined` so one bad body never fails a read. */
export const StoredSandboxSchema = SandboxSchema.optional().catch(undefined);
