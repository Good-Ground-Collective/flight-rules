import { z } from 'zod'
import type { CloneLocator } from '../../git/clone-locator/clone-locator.js'
import type { CloneLocation } from '../../git/clone-locator/clone-locator.schema.js'
import type { MissionTicket } from './mission-classifier.js'

const PropsSchema = z.object({
  repository: z.string().optional().describe('The `repo` from config: where a ticket that names no repository belongs unless the mission is mixed.'),
  cwd: z.string().min(1).describe('The launch directory, which is the clone of the configured `repo` when its `origin` says so.'),
  getCloneLocator: z.custom<() => CloneLocator>((value) => typeof value === 'function').optional(),
  getOriginRepository: z
    .custom<(cwd: string) => Promise<string | null>>((value) => typeof value === 'function')
    .describe('The lowercased `host/owner/name` the clone at `cwd` has as its `origin`, or null when it has none.'),
})

export type MissionRepositoryResolverProps = z.input<typeof PropsSchema>

/** A ticket as the tracker reports it, before its repository is resolved. */
export type MissionScopeTicket = Pick<MissionTicket, 'id' | 'title' | 'status' | 'epicId' | 'repository' | 'blockedBy'>

export interface ResolvedRepository {
  repository: string
  location: CloneLocation
}

export interface ResolvedMission {
  tickets: MissionTicket[]
  repositories: ResolvedRepository[]
  warnings: string[]
}

/**
 * Decides which repository each open ticket belongs to and where its clone is. A ticket with no
 * `repository` belongs to the configured `repo`, unless some ticket names a different repository: then
 * the mission is mixed and an unset ticket is never guessed. The launch directory is the clone of the
 * configured `repo` only when its `origin` is that repository; otherwise the clone locator finds it, as it does every other repository.
 */
export class MissionRepositoryResolver {
  private readonly props: z.output<typeof PropsSchema>

  constructor(props: MissionRepositoryResolverProps) {
    this.props = PropsSchema.parse(props)
  }

  async resolve(tickets: MissionScopeTicket[], isOpen: (ticket: MissionScopeTicket) => boolean): Promise<ResolvedMission> {
    const spellings = this.spellings(tickets)
    const configured = this.props.repository === undefined ? null : this.props.repository.toLowerCase()
    const mixed = tickets.some((ticket) => ticket.repository !== null && ticket.repository.toLowerCase() !== configured)
    const warnings: string[] = []

    const spellingFor = (ticket: MissionScopeTicket): string | null => (ticket.repository === null ? null : (spellings.get(ticket.repository.toLowerCase()) ?? null))
    const fallback = mixed || this.props.repository === undefined ? null : this.props.repository
    const placed = tickets.map((ticket) => ({ ticket, resolved: spellingFor(ticket) ?? fallback }))

    const readable = new Set(placed.flatMap(({ ticket, resolved }) => (resolved !== null && isOpen(ticket) ? [resolved] : [])))
    const locations = new Map<string, CloneLocation>()
    await Promise.all(
      [...readable].map(async (repository) => {
        locations.set(repository, await this.locate(repository, configured, warnings))
      }),
    )

    return {
      tickets: placed.map(({ ticket, resolved }) => this.resolveTicket(ticket, resolved, isOpen(ticket), mixed, locations)),
      repositories: [...locations.entries()].map(([repository, location]) => ({ repository, location })).sort((a, b) => (a.repository < b.repository ? -1 : 1)),
      warnings,
    }
  }

  private spellings(tickets: MissionScopeTicket[]): Map<string, string> {
    const spellings = new Map<string, string>()
    if (this.props.repository !== undefined) spellings.set(this.props.repository.toLowerCase(), this.props.repository)
    for (const ticket of tickets) {
      if (ticket.repository !== null && !spellings.has(ticket.repository.toLowerCase())) spellings.set(ticket.repository.toLowerCase(), ticket.repository)
    }
    return spellings
  }

  private async locate(repository: string, configured: string | null, warnings: string[]): Promise<CloneLocation> {
    if (repository.toLowerCase() === configured && (await this.launchIsClone(repository))) return { repository, status: 'found', paths: [this.props.cwd] }
    const locator = this.props.getCloneLocator
    if (locator === undefined) return { repository, status: 'missing', paths: [] }
    try {
      return await locator().locate(repository)
    } catch (error) {
      warnings.push(`could not look for a clone of ${repository}: ${error instanceof Error ? error.message : String(error)}`)
      return { repository, status: 'missing', paths: [] }
    }
  }

  private async launchIsClone(repository: string): Promise<boolean> {
    const origin = await this.props.getOriginRepository(this.props.cwd).catch(() => null)
    return origin !== null && origin.split('/').slice(1).join('/') === repository.toLowerCase()
  }

  private resolveTicket(
    ticket: MissionScopeTicket,
    resolved: string | null,
    open: boolean,
    mixed: boolean,
    locations: Map<string, CloneLocation>,
  ): MissionTicket {
    const location = resolved === null || !open ? undefined : locations.get(resolved)
    const clonePaths = location?.status === 'found' || location?.status === 'ambiguous' ? location.paths : []
    let repositoryProblem: MissionTicket['repositoryProblem'] = null
    if (open && ticket.repository === null && mixed) repositoryProblem = 'unset'
    else if (location?.status === 'missing') repositoryProblem = 'no-clone'
    else if (location?.status === 'ambiguous') repositoryProblem = 'ambiguous-clone'
    const cloneReason = location?.status === 'ambiguous' ? (location.reason ?? null) : null
    return { ...ticket, resolvedRepository: resolved, repositoryProblem, clonePaths, cloneReason }
  }
}
