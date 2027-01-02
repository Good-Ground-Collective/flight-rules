import type { KeychainToolName } from "./keychain-tool/keychain-tool.js";

/** Raised when the keychain has not answered in time, as when a prompt is waiting for the person. */
export class KeychainTimeoutError extends Error {
  override name = "KeychainTimeoutError";

  constructor(props: { timeoutMs: number }) {
    super(`The keychain did not answer within ${props.timeoutMs} ms. It may be locked and waiting for a password.`);
  }
}

/** Raised when the keychain would have to ask the person and may not, as in a background session. */
export class KeychainLockedError extends Error {
  override name = "KeychainLockedError";

  constructor() {
    super("The keychain is locked or may not ask for permission here. Unlock it, or run this where it can ask you.");
  }
}

/** Raised when access to the keychain is denied. */
export class KeychainRefusedError extends Error {
  override name = "KeychainRefusedError";

  constructor() {
    super("The keychain refused access (status 51).");
  }
}

/** Raised when the keychain's tool cannot be run or fails in another way. */
export class KeychainCommandError extends Error {
  override name = "KeychainCommandError";

  constructor(props: { tool: KeychainToolName } & ({ status: number | null } | { code: string })) {
    let failure: string;
    if ("code" in props) failure = `could not be run (${props.code})`;
    else if (props.status === null) failure = "was stopped";
    else failure = `ended with status ${props.status}`;
    super(`The keychain could not be used: ${props.tool} ${failure}.`);
  }
}

/** Raised when a saved entry does not read back as it was given. */
export class KeychainNotSavedError extends Error {
  override name = "KeychainNotSavedError";

  constructor() {
    super("The keychain did not keep the secret.");
  }
}

/** Raised when an entry holds something other than a verifier. */
export class DamagedKeychainEntryError extends Error {
  override name = "DamagedKeychainEntryError";

  constructor() {
    super("The keychain entry of the Jira login does not hold what flight-rules saved. Sign in again.");
  }
}

/** Raised before anything is run when an id or a verifier could not safely be handed to the keychain. */
export class InvalidKeychainValueError extends Error {
  override name = "InvalidKeychainValueError";

  constructor(props: { value: "id" | "verifier" }) {
    super(`The ${props.value} for the keychain does not have its expected form.`);
  }
}
