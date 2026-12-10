/** The frozen-lockfile install exited with an error. */
export class PackageInstallError extends Error {
  override name = "PackageInstallError";
  readonly manager: string;
  readonly directory: string;

  constructor(props: { manager: string; directory: string; cause?: unknown }) {
    const detail = props.cause instanceof Error ? `: ${props.cause.message}` : "";
    super(`${props.manager} install failed in ${props.directory}${detail}`, { cause: props.cause });
    this.manager = props.manager;
    this.directory = props.directory;
  }
}
