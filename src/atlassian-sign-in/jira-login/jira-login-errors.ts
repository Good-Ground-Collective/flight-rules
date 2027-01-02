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

/** Raised when signing out removed the login file and left its keychain entry behind. */
export class UnremovedJiraKeychainEntryError extends Error {
  override name = "UnremovedJiraKeychainEntryError";

  constructor(props: { service: string; account: string; reason: string }) {
    super(
      `The Jira login was removed from this computer, but its keychain entry was not (service ${props.service}, account ${props.account}): ${props.reason} The entry alone cannot be used to sign in.`,
    );
  }
}

/** Raised when the login says its verifier is in a keychain, and none can be reached from this process. */
export class NoKeychainForJiraLoginError extends Error {
  override name = "NoKeychainForJiraLoginError";

  constructor(props: { path: string }) {
    super(
      `The Jira login in ${props.path} keeps its secret in a keychain, and none can be reached from here. On Linux that takes secret-tool on PATH and DBUS_SESSION_BUS_ADDRESS set, as in a desktop session. Or sign in again with \`flight-rules auth login jira\`.`,
    );
  }
}

/** Raised when the keychain has no entry for the saved login. */
export class MissingJiraVerifierError extends Error {
  override name = "MissingJiraVerifierError";

  constructor(props: { path: string }) {
    super(`The keychain has no secret for the Jira login in ${props.path}. Sign in again.`);
  }
}
