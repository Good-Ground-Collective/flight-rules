/** The pull request number is not in the repository, so there are no signals to read. */
export class PullRequestNotFoundError extends Error {
  override name = 'PullRequestNotFoundError'

  constructor(props: { number: number; repo: string }) {
    super(`pull request #${props.number} was not found in ${props.repo}`)
  }
}
