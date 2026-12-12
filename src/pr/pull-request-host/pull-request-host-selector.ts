import { z } from 'zod'
import type { PullRequestHost } from './pull-request-host.js'

const PropsSchema = z.object({
  getPrHost: z.custom<() => PullRequestHost>((value) => typeof value === 'function').optional(),
  getPrHostFor: z.custom<(repository: string) => PullRequestHost>((value) => typeof value === 'function').optional(),
  repository: z.string().optional().describe('The `repo` from config, which `getPrHost` is bound to.'),
})

export type PullRequestHostSelectorProps = z.input<typeof PropsSchema>

/**
 * Chooses the pull request host for a repository: `getPrHostFor` when it exists, otherwise `getPrHost` for
 * the configured `repo` or a repository that is not named (null). Anything else has no host.
 */
export class PullRequestHostSelector {
  private readonly props: z.output<typeof PropsSchema>

  constructor(props: PullRequestHostSelectorProps) {
    this.props = PropsSchema.parse(props)
  }

  /** The host for the repository, or undefined when none is configured for it; the caller names the failure. */
  select(repository: string | null): PullRequestHost | undefined {
    const { getPrHost, getPrHostFor } = this.props
    if (repository !== null && getPrHostFor !== undefined) return getPrHostFor(repository)
    const launchRepository = repository === null || repository.toLowerCase() === this.props.repository?.toLowerCase()
    return launchRepository ? getPrHost?.() : undefined
  }
}
