/** Raised when another process held the lock for as long as the caller would wait. */
export class LoginLockBusyError extends Error {
  override name = "LoginLockBusyError";

  constructor(props: { path: string; waitMs: number }) {
    super(`Another process is changing the Jira login; gave up after ${props.waitMs} ms waiting for ${props.path}.`);
  }
}

/** Raised when the lock cannot be made or looked at, so a change to the login could not be saved either. */
export class LoginLockUnavailableError extends Error {
  override name = "LoginLockUnavailableError";

  constructor(props: { path: string; code: string }) {
    super(`The Jira login lock ${props.path} cannot be made (${props.code}).`);
  }
}
