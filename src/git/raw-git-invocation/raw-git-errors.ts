/** A message file named on a raw git command line could not be read. */
export class RawGitMessageFileError extends Error {
  override name = "RawGitMessageFileError";
  readonly messageFile: string;

  constructor(props: { messageFile: string; cause?: unknown }) {
    super(`cannot read commit message file ${props.messageFile}`, { cause: props.cause });
    this.messageFile = props.messageFile;
  }
}
