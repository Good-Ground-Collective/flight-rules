/** `whoami` could not read the login the command is running as. */
export class WhoamiLoginUnreadableError extends Error {
  override name = "WhoamiLoginUnreadableError";

  constructor(props: { reason: string; cause?: unknown }) {
    super(`Cannot tell who this command is acting as: ${props.reason}`, props.cause === undefined ? undefined : { cause: props.cause });
  }
}
