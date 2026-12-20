/** A signed push stopped before it could leave the remote branch in a state the owner would not expect. */
export class SignedPushError extends Error {
  override name = "SignedPushError";
}

export class SignedPushForceRefusedError extends SignedPushError {
  override name = "SignedPushForceRefusedError";

  constructor() {
    super(
      "Force-pushing as the app is refused: signed pushes only ever fast-forward. Force-pushing stays an owner action: run flight-rules --as me git push --force",
    );
  }
}

export class SignedPushNotFastForwardError extends SignedPushError {
  override name = "SignedPushNotFastForwardError";

  constructor(props: { branch: string; detail: string }) {
    super(`Cannot push ${props.branch} as a fast-forward: ${props.detail}`);
  }
}

export class SignedPushForeignAuthorError extends SignedPushError {
  override name = "SignedPushForeignAuthorError";

  constructor(props: { commit: string; author: string; botEmail: string }) {
    super(
      `Commit ${props.commit} is authored by ${props.author}, not by the app (${props.botEmail}), so it cannot be pushed signed as the app. Push it as yourself: flight-rules --as me git push`,
    );
  }
}

export class SignedPushBlobTooLargeError extends SignedPushError {
  override name = "SignedPushBlobTooLargeError";

  constructor(props: { path: string; commit: string; bytes: number; limitBytes: number }) {
    super(
      `${props.path} in commit ${props.commit} is ${props.bytes} bytes, over the ${props.limitBytes} byte limit for a signed push`,
    );
  }
}

export class SignedPushUnsignedError extends SignedPushError {
  override name = "SignedPushUnsignedError";

  constructor(props: { commit: string; reason: string }) {
    super(
      `GitHub did not sign the recreation of commit ${props.commit} (verification reason: ${props.reason}); nothing was pushed`,
    );
  }
}

export class SignedPushTreeMismatchError extends SignedPushError {
  override name = "SignedPushTreeMismatchError";

  constructor(props: { commit: string; expected: string; actual: string }) {
    super(
      `GitHub built tree ${props.actual} for commit ${props.commit} but the local tree is ${props.expected}; nothing was pushed`,
    );
  }
}

export class SignedPushLocalBranchMovedError extends SignedPushError {
  override name = "SignedPushLocalBranchMovedError";

  constructor(props: { remote: string; branch: string; pushedHead: string }) {
    super(
      `${props.branch} moved locally while it was being pushed, so it was left alone. The remote branch is at ${props.pushedHead}. To catch up, run git fetch ${props.remote} ${props.branch}, then git update-ref refs/heads/${props.branch} ${props.pushedHead} or git reset --hard ${props.pushedHead}`,
    );
  }
}

export class SignedPushLocalSyncError extends SignedPushError {
  override name = "SignedPushLocalSyncError";

  constructor(props: { remote: string; branch: string; pushedHead: string; cause: string }) {
    super(
      `${props.remote}/${props.branch} was pushed and is at ${props.pushedHead}, but the local branch could not be brought up to date: ${props.cause}. To catch up, run git fetch ${props.remote} ${props.branch}, then git update-ref refs/heads/${props.branch} ${props.pushedHead} or git reset --hard ${props.pushedHead}`,
    );
  }
}

export class SignedPushApiError extends SignedPushError {
  override name = "SignedPushApiError";
  readonly status: number | undefined;

  constructor(props: { request: string; status: number | undefined; message: string }) {
    super(`GitHub rejected ${props.request}${props.status === undefined ? "" : ` (${props.status})`}: ${props.message}`);
    this.status = props.status;
  }
}
