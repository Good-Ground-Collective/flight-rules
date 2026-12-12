import { z } from 'zod'
import type { OpenPullRequest, PullRequestHost } from '../../pr/pull-request-host/pull-request-host.js'
import { PullRequestHostSelector } from '../../pr/pull-request-host/pull-request-host-selector.js'
import { PullRequestHostUnavailableError } from './review-plan-errors.js'
import { MissionRepositoryPlacement } from '../mission-status/mission-repository-placement.js'

const PropsSchema = z.object({
  getPrHost: z.custom<() => PullRequestHost>((value) => typeof value === 'function').optional(),
  getPrHostFor: z.custom<(repository: string) => PullRequestHost>((value) => typeof value === 'function').optional(),
  repository: z.string().optional().describe('The `repo` from config, which a ticket naming no repository belongs to.'),
})

export type ReviewPlanPullRequestReaderProps = z.input<typeof PropsSchema>

export interface ReviewPlanTicket {
  id: string
  repository?: string | null | undefined
  trackerRepository?: string | undefined
}

export interface ReviewPlanPullRequestReads {
  pullRequests: OpenPullRequest[]
  defaultBranch: string
  defaultBranchByTicket: Record<string, string>
  warnings: string[]
}

interface RepositoryGroup {
  key: string
  repository: string | null
  ids: string[]
}

interface GroupRead {
  group: RepositoryGroup
  pullRequests: OpenPullRequest[]
  defaultBranch: string | null
  error: string | null
}

/**
 * Lists the open pull requests of the in-review tickets from the repository each ticket belongs to, one read
 * per repository (compared case-insensitively), concurrently. A ticket with no repository, or naming the
 * configured `repo`, belongs to the configured repository, unless a ticket names another repository: then
 * an unset ticket is left out with a warning, as the mission status does.
 *
 * The configured repository is read through `getPrHostFor(repo)` when it exists, never through `getPrHost`,
 * so the global `--repository` flag, which selects the host for `pr` commands only, does not redirect
 * review-plan reads. Without a configured `repo` the launch host (`getPrHost`) is read.
 *
 * A repository whose host is missing or whose read rejects does not stop the others: a warning names it and
 * its tickets are planned as having no open pull request. Warnings follow the order the repositories are
 * first seen in, after those for unset tickets. Only when no repository could be read at all is there no
 * default branch to judge stacking against, and the read throws PullRequestHostUnavailableError. The
 * reported default branch is the configured repository's when it was read, otherwise that of the first
 * repository read in name order.
 */
export class ReviewPlanPullRequestReader {
  private readonly props: z.output<typeof PropsSchema>

  constructor(props: ReviewPlanPullRequestReaderProps) {
    this.props = PropsSchema.parse(props)
  }

  async read(tickets: readonly ReviewPlanTicket[], ids: readonly string[]): Promise<ReviewPlanPullRequestReads> {
    const { groups, warnings } = this.groupByRepository(tickets, ids)
    const hosts = this.hostSelector()
    const reads = await Promise.all(groups.map((group) => this.readGroup(group, hosts)))
    for (const read of reads) {
      if (read.error !== null) warnings.push(`pull requests of ${read.group.repository ?? 'the launch repository'} could not be read; its tickets are planned as having no open pull request: ${read.error}`)
    }
    return this.assemble(reads, warnings)
  }

  private groupByRepository(tickets: readonly ReviewPlanTicket[], ids: readonly string[]): { groups: RepositoryGroup[]; warnings: string[] } {
    const placement = new MissionRepositoryPlacement({ ...this.configured(), tickets: tickets.map(({ repository, trackerRepository }) => ({ repository, trackerRepository })) })
    const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]))
    const groups = new Map<string, RepositoryGroup>()
    const warnings: string[] = []
    for (const id of ids) {
      const named = byId.get(id)?.repository ?? null
      const tracker = byId.get(id)?.trackerRepository
      if (placement.isUnset(named, tracker)) {
        warnings.push(`${id}: in review with no repository while other tickets name different repositories; its repository is unset, so its pull request was not read`)
        continue
      }
      const repository = placement.place(named, tracker)
      const key = repository?.toLowerCase() ?? ''
      const group = groups.get(key) ?? { key, repository, ids: [] }
      group.ids.push(id)
      groups.set(key, group)
    }
    if (groups.size === 0) {
      const configured = this.props.repository
      const key = configured?.toLowerCase() ?? ''
      groups.set(key, { key, repository: configured === undefined ? null : placement.place(configured), ids: [] })
    }
    return { groups: [...groups.values()], warnings }
  }

  private hostSelector(): PullRequestHostSelector {
    const { getPrHost, getPrHostFor } = this.props
    return new PullRequestHostSelector({
      ...(getPrHost === undefined ? {} : { getPrHost }),
      ...(getPrHostFor === undefined ? {} : { getPrHostFor }),
      ...this.configured(),
    })
  }

  private configured(): { repository?: string } {
    return this.props.repository === undefined ? {} : { repository: this.props.repository }
  }

  private async readGroup(group: RepositoryGroup, hosts: PullRequestHostSelector): Promise<GroupRead> {
    try {
      const host = hosts.select(group.repository)
      if (host === undefined) throw new PullRequestHostUnavailableError('pull request host is unavailable for review planning')
      const pullRequests = group.ids.length > 0 ? await host.listOpenPullRequestsForTickets(group.ids) : []
      return { group, pullRequests, defaultBranch: await host.defaultBranch(), error: null }
    } catch (error) {
      return { group, pullRequests: [], defaultBranch: null, error: error instanceof Error ? error.message : String(error) }
    }
  }

  private assemble(reads: GroupRead[], warnings: string[]): ReviewPlanPullRequestReads {
    const succeeded = reads.filter((read): read is GroupRead & { defaultBranch: string } => read.defaultBranch !== null)
    const configuredKey = this.props.repository?.toLowerCase() ?? ''
    const primary = succeeded.find((read) => read.group.key === configuredKey) ?? [...succeeded].sort((a, b) => (a.group.key < b.group.key ? -1 : 1))[0]
    if (primary === undefined) throw new PullRequestHostUnavailableError(`no pull request host could be read for review planning: ${warnings.join('; ')}`)
    return {
      pullRequests: reads.flatMap((read) => read.pullRequests),
      defaultBranch: primary.defaultBranch,
      defaultBranchByTicket: Object.fromEntries(succeeded.flatMap((read) => read.group.ids.map((id) => [id, read.defaultBranch]))),
      warnings,
    }
  }
}
