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

/** The head commit has no reviewer check that ran in a GitHub Actions run, so there is no run to re-run. */
export class ReviewerRunNotFoundError extends Error {
  override name = 'ReviewerRunNotFoundError'

  constructor(props: { number: number; headSha: string; reason: string }) {
    super(`no reviewer run to re-run on pull request #${props.number} at ${props.headSha}: ${props.reason}`)
  }
}

/** Differently named reviewer checks on the head commit belong to different workflow runs, so none can be picked safely. */
export class ReviewerRunAmbiguousError extends Error {
  override name = 'ReviewerRunAmbiguousError'

  constructor(props: { number: number; headSha: string; runIds: readonly number[] }) {
    super(`reviewer checks on pull request #${props.number} at ${props.headSha} belong to several runs (${props.runIds.join(', ')}); re-run the right one by hand`)
  }
}
