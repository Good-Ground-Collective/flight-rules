export class LaunchCheckoutChangedError extends Error {
  override name = "LaunchCheckoutChangedError";
}

export class UnsafeQaInstructionsPathError extends Error {
  override name = "UnsafeQaInstructionsPathError";
}

export class QaInstructionsPathNotFoundError extends Error {
  override name = "QaInstructionsPathNotFoundError";
}

export class UnknownOperationError extends Error {
  override name = "UnknownOperationError";
}
