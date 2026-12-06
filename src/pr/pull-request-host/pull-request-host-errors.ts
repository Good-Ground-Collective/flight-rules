/** The pull request number is not in the repository, so there are no signals to read. */
export class PullRequestNotFoundError extends Error {
  override name = 'PullRequestNotFoundError'

  constructor(props: { number: number; repo: string }) {
    super(`pull request #${props.number} was not found in ${props.repo}`)
  }
}

/** gh accepted the merge call but the pull request shows neither as merged, queued nor with auto-merge on. */
export class MergeNotConfirmedError extends Error {
  override name = 'MergeNotConfirmedError'

  constructor(props: { number: number; state: string }) {
    super(`pull request #${props.number} is ${props.state} after the merge call; it is not merged, queued or set to auto-merge`)
  }
}
