/** An error that ends the process with a specific exit code after any output has been printed. */
export class ExitCodeError extends Error {
  override name = "ExitCodeError";

  readonly exitCode: number;

  constructor(props: { exitCode: number; message?: string }) {
    super(props.message ?? "");
    this.exitCode = props.exitCode;
  }
}

export class AskUsageError extends ExitCodeError {
  override name = "AskUsageError";

  constructor(message: string) {
    super({ exitCode: 3, message });
  }
}

export class CommentsUsageError extends ExitCodeError {
  override name = "CommentsUsageError";

  constructor(message: string) {
    super({ exitCode: 3, message });
  }
}

export class ShowUsageError extends ExitCodeError {
  override name = "ShowUsageError";

  constructor(message: string) {
    super({ exitCode: 3, message });
  }
}

export class ArtifactIndexError extends ExitCodeError {
  override name = "ArtifactIndexError";

  constructor(message: string) {
    super({ exitCode: 3, message });
  }
}
