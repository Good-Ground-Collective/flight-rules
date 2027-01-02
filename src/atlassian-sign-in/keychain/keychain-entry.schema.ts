import { z } from "zod";
import { VerifierSchema } from "../jira-login/login-secrets.schema.js";

/** What marks an entry's value, so a value of another shape is never taken for a verifier. */
export const keychainEntryPrefix = "fr1.";

export const KeychainEntrySchema = z
  .string()
  .trim()
  .startsWith(keychainEntryPrefix)
  .transform((value) => value.slice(keychainEntryPrefix.length))
  .pipe(VerifierSchema);
