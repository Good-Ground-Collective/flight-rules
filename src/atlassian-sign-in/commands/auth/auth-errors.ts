/** Raised when `--port` is not a port the browser can be sent back to. */
export class InvalidSignInPortError extends Error {
  override name = "InvalidSignInPortError";

  constructor() {
    super("--port takes a number from 1024 to 65535.");
  }
}

/** Raised when `--site` names a site the sign-in did not approve. */
export class UnapprovedSiteError extends Error {
  override name = "UnapprovedSiteError";

  constructor(props: { site: string; approved: string[] }) {
    super(`${props.site} was not approved in this sign-in, so nothing was saved. Approved: ${props.approved.join(", ")}.`);
  }
}

/** Raised when several sites were approved, nothing decides between them and there is no one to ask. */
export class UndecidedSiteError extends Error {
  override name = "UndecidedSiteError";

  constructor(props: { approved: string[] }) {
    super(`Several sites were approved, so nothing was saved. Run again with --site and one of: ${props.approved.join(", ")}.`);
  }
}
