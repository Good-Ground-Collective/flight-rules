import { LoginIdSchema, VerifierSchema } from "../jira-login/login-secrets.schema.js";
import { keychainEntryPrefix } from "./keychain-entry.schema.js";
import { InvalidKeychainValueError } from "./keychain-errors.js";

/** What may be handed to a keychain's tool, checked before anything is run. */
export interface KeychainValues {
  /** The account an entry is filed under. Refuses an id that could add to a command. */
  account(id: string): string;
  /** The value of the entry that holds this verifier. */
  entry(verifier: string): string;
}

export class CheckedKeychainValues implements KeychainValues {
  account(id: string): string {
    if (!LoginIdSchema.safeParse(id).success) throw new InvalidKeychainValueError({ value: "id" });
    return id;
  }

  entry(verifier: string): string {
    if (!VerifierSchema.safeParse(verifier).success) throw new InvalidKeychainValueError({ value: "verifier" });
    return `${keychainEntryPrefix}${verifier}`;
  }
}

export const keychainValues: KeychainValues = new CheckedKeychainValues();
