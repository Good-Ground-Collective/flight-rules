/** Raised when the login file is there and the system will not let it be read. */
export class UnreadableJiraLoginError extends Error {
  override name = "UnreadableJiraLoginError";

  constructor(props: { path: string; code: string }) {
    super(`The Jira login file ${props.path} cannot be read (${props.code}).`);
  }
}

/** Raised when the login file does not hold a login. The file is left as it is. */
export class DamagedJiraLoginError extends Error {
  override name = "DamagedJiraLoginError";

  constructor(props: { path: string }) {
    super(`The Jira login file ${props.path} is damaged. Remove it and sign in again.`);
  }
}

/** Raised when a login could not be saved, which leaves the saved one as it was. */
export class UnsavedJiraLoginError extends Error {
  override name = "UnsavedJiraLoginError";

  constructor(props: { path: string; reason: string }) {
    super(`The Jira login could not be saved to ${props.path}: ${props.reason}.`);
  }
}

/** Raised when signing out cannot remove the login file. */
export class UnremovedJiraLoginError extends Error {
  override name = "UnremovedJiraLoginError";

  constructor(props: { path: string; code: string }) {
    super(`The Jira login file ${props.path} could not be removed (${props.code}).`);
  }
}

/** Raised when the login says its verifier is in a keychain, and this system has none. */
export class NoKeychainForJiraLoginError extends Error {
  override name = "NoKeychainForJiraLoginError";

  constructor(props: { path: string }) {
    super(`The Jira login in ${props.path} keeps its secret in a keychain, and this system has none.`);
  }
}

/** Raised when the keychain has no entry for the saved login. */
export class MissingJiraVerifierError extends Error {
  override name = "MissingJiraVerifierError";

  constructor(props: { path: string }) {
    super(`The keychain has no secret for the Jira login in ${props.path}. Sign in again.`);
  }
}
