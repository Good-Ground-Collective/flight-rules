/** Who a sign-in sends requests to. */
export type SignInParty = "the sign-in service" | "Atlassian";

/** Raised when the port asked for is in use. */
export class SignInPortTakenError extends Error {
  override name = "SignInPortTakenError";

  constructor(props: { port: number }) {
    super(`Port ${props.port} is already in use. Pick another with --port.`);
  }
}

/** Raised when nothing can listen on this computer for the browser's answer. */
export class SignInListenerError extends Error {
  override name = "SignInListenerError";

  constructor(props: { code: string }) {
    super(`Cannot listen on this computer for the browser's answer (${props.code}).`);
  }
}

/** Raised when no answer came from the browser in time. */
export class SignInTimedOutError extends Error {
  override name = "SignInTimedOutError";

  constructor() {
    super("The sign-in was not approved in time. Run the command again.");
  }
}

/** Raised when the caller ends an attempt before it finishes. */
export class SignInCancelledError extends Error {
  override name = "SignInCancelledError";

  constructor() {
    super("The sign-in was cancelled.");
  }
}

/** Raised when the person declines in the browser. */
export class SignInDeclinedError extends Error {
  override name = "SignInDeclinedError";

  constructor() {
    super("The sign-in was not approved in the browser.");
  }
}

/** Raised when Atlassian reports anything else than a refusal by the person. */
export class SignInFailedAtAtlassianError extends Error {
  override name = "SignInFailedAtAtlassianError";

  constructor() {
    super("Atlassian could not complete the sign-in. Run the command again.");
  }
}

/** Raised when the sign-in service does not accept the answer, which lasts only a short while. */
export class SignInAnswerRefusedError extends Error {
  override name = "SignInAnswerRefusedError";

  constructor() {
    super("The sign-in service did not accept the browser's answer; it may have expired. Run the command again.");
  }
}

/** Raised when too many sign-ins have been asked for. */
export class SignInRateLimitedError extends Error {
  override name = "SignInRateLimitedError";

  constructor(props: { retryAfterSeconds: number | undefined }) {
    const wait = props.retryAfterSeconds === undefined ? "a little" : `${props.retryAfterSeconds} seconds`;
    super(`Too many sign-ins just now. Wait ${wait} and run the command again.`);
  }
}

/** Raised when the sign-in service cannot get an answer out of Atlassian. */
export class AtlassianUnavailableForSignInError extends Error {
  override name = "AtlassianUnavailableForSignInError";

  constructor() {
    super("The sign-in service could not reach Atlassian. Run the command again later.");
  }
}

/** Raised when a request is answered with a status that has no other meaning here. */
export class UnexpectedSignInStatusError extends Error {
  override name = "UnexpectedSignInStatusError";

  constructor(props: { party: SignInParty; status: number }) {
    super(`The sign-in failed: ${props.party} answered with status ${props.status}. Run the command again later.`);
  }
}

/** Raised when a request cannot be delivered or its answer cannot be received. */
export class SignInUnreachableError extends Error {
  override name = "SignInUnreachableError";

  constructor(props: { party: SignInParty }) {
    super(`Cannot reach ${props.party}. Check the network and run the command again.`);
  }
}

/** Raised when a request is not answered in time. */
export class SignInRequestTimedOutError extends Error {
  override name = "SignInRequestTimedOutError";

  constructor(props: { party: SignInParty }) {
    super(`No answer in time from ${props.party}. Run the command again.`);
  }
}

/** Raised when an answer does not have the expected shape. */
export class MalformedSignInAnswerError extends Error {
  override name = "MalformedSignInAnswerError";

  constructor(props: { party: SignInParty }) {
    super(`The answer from ${props.party} could not be understood. Run the command again later.`);
  }
}

/** Raised when none of the approved sites grants access to Jira. */
export class NoJiraSiteError extends Error {
  override name = "NoJiraSiteError";

  constructor() {
    super("No Jira site was approved. Run the command again and pick a site that has Jira.");
  }
}

/** Raised when another process took the login lock over before the new login was saved. */
export class LostLoginLockError extends Error {
  override name = "LostLoginLockError";

  constructor() {
    super("Another process took over the Jira login before this sign-in was saved. Run the command again.");
  }
}
