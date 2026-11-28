/** A message file named on a raw git command line could not be read. */
export class RawGitMessageFileError extends Error {
  override name = "RawGitMessageFileError";
  readonly messageFile: string;

  constructor(props: { messageFile: string; cause?: unknown }) {
    super(`cannot read commit message file ${props.messageFile}`, { cause: props.cause });
    this.messageFile = props.messageFile;
  }
}

/** A raw git command line would commit an empty message once Claude attribution is removed. */
export class RawGitEmptyMessageError extends Error {
  override name = "RawGitEmptyMessageError";

  constructor() {
    super("commit message is empty after attribution stripping");
  }
}

/** A raw git command line asked for the message on standard input more than once. */
export class RawGitStdinReusedError extends Error {
  override name = "RawGitStdinReusedError";

  constructor() {
    super("standard input can supply only one -F - message");
  }
}
