import { z } from 'zod'

const PropsSchema = z.object({
  repository: z.string().optional().describe('The `repo` from config: where a ticket that names no repository belongs unless the mission is mixed.'),
  tickets: z.array(z.object({ repository: z.string().nullable().optional() })).describe('Every ticket of the mission; only the repository each names counts.'),
})

export type MissionRepositoryPlacementProps = z.input<typeof PropsSchema>

/**
 * The rule for which repository a ticket belongs to. Repositories compare case-insensitively and the
 * configured `repo` folds into its own spelling. A ticket naming no repository belongs to the configured
 * `repo`, unless some ticket names a different one: then the mission is mixed and an unset ticket is
 * never guessed.
 */
export class MissionRepositoryPlacement {
  readonly mixed: boolean
  private readonly spellings = new Map<string, string>()
  private readonly fallback: string | null

  constructor(props: MissionRepositoryPlacementProps) {
    const { repository, tickets } = PropsSchema.parse(props)
    const configured = repository === undefined ? null : repository.toLowerCase()
    if (repository !== undefined) this.spellings.set(repository.toLowerCase(), repository)
    for (const { repository: named } of tickets) {
      if (named != null && !this.spellings.has(named.toLowerCase())) this.spellings.set(named.toLowerCase(), named)
    }
    this.mixed = tickets.some(({ repository: named }) => named != null && named.toLowerCase() !== configured)
    this.fallback = this.mixed || repository === undefined ? null : repository
  }

  /** The repository, in its first-seen spelling, a ticket naming `repository` belongs to; null when none is known. */
  place(repository: string | null | undefined): string | null {
    if (repository == null) return this.fallback
    return this.spellings.get(repository.toLowerCase()) ?? null
  }

  /** True for a ticket that names no repository in a mixed mission, which is never placed. */
  isUnset(repository: string | null | undefined): boolean {
    return repository == null && this.mixed
  }
}
