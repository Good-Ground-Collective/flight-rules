import { z } from 'zod'

const PropsSchema = z.object({
  repository: z.string().optional().describe('The `repo` from config: where a ticket that names no repository belongs unless the mission is mixed.'),
  tickets: z.array(z.object({ repository: z.string().nullable().optional(), trackerRepository: z.string().optional() })).describe('Every ticket of the mission; the repository each stores and, apart from it, the repository its tracker issue lives in.'),
})

export type MissionRepositoryPlacementProps = z.input<typeof PropsSchema>

/**
 * The rule for which repository a ticket belongs to. Repositories compare case-insensitively and the
 * configured `repo` folds into its own spelling. A ticket naming no repository belongs to the configured
 * `repo`, unless some ticket stores a different one: then the mission is mixed and an unset ticket is
 * never guessed. A ticket whose tracker issue lives in another repository (`trackerRepository`) is placed there when
 * it stores none, and does not make the mission mixed.
 */
export class MissionRepositoryPlacement {
  readonly mixed: boolean
  private readonly spellings = new Map<string, string>()
  private readonly fallback: string | null

  constructor(props: MissionRepositoryPlacementProps) {
    const { repository, tickets } = PropsSchema.parse(props)
    const configured = repository === undefined ? null : repository.toLowerCase()
    if (repository !== undefined) this.spellings.set(repository.toLowerCase(), repository)
    for (const { repository: stored, trackerRepository } of tickets) {
      for (const named of [stored, trackerRepository]) {
        if (named != null && !this.spellings.has(named.toLowerCase())) this.spellings.set(named.toLowerCase(), named)
      }
    }
    this.mixed = tickets.some(({ repository: named }) => named != null && named.toLowerCase() !== configured)
    this.fallback = this.mixed || repository === undefined ? null : repository
  }

  /** The repository, in its first-seen spelling, a ticket belongs to: its stored one, else its tracker issue's, else the fallback; null when none is known. */
  place(repository: string | null | undefined, trackerRepository?: string): string | null {
    const named = repository ?? trackerRepository
    if (named == null) return this.fallback
    return this.spellings.get(named.toLowerCase()) ?? null
  }

  /** True for a ticket that names no repository, stored or tracker, in a mixed mission, which is never placed. */
  isUnset(repository: string | null | undefined, trackerRepository?: string): boolean {
    return repository == null && trackerRepository === undefined && this.mixed
  }
}
