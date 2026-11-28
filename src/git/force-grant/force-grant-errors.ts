/** A force grant was asked for outside a git repository, so there is nowhere to record it. */
export class ForceGrantRepositoryError extends Error {
  override name = "ForceGrantRepositoryError";
  readonly cwd: string;

  constructor(props: { cwd: string; cause?: unknown }) {
    super(`cannot record a force grant: ${props.cwd} is not inside a git repository`, { cause: props.cause });
    this.cwd = props.cwd;
  }
}
