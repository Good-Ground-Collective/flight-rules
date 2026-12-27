/** Raised when an initiative's body and metadata together are too long for its GitHub Project README. */
export class ProjectReadmeTooLongError extends Error {
  override name = "ProjectReadmeTooLongError";

  constructor(props: { length: number; limit: number }) {
    super(
      `the initiative README would be ${props.length} characters with its LLM Context block, over the limit of ${props.limit}; shorten the body`,
    );
  }
}
