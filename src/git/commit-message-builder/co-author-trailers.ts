import { AttributionStripper } from '../../shared/attribution-stripper/attribution-stripper.js'
import {
  CoAuthorTrailersPropsSchema,
  type CoAuthorTrailersProps,
} from './commit-message.schema.js'

const coAuthoredBy = /^co-authored-by:\s*.*<([^<>]+)>\s*$/i

/**
 * The trailers a commit carries before its Flight-Rules ones: the caller's
 * footers without Claude attribution, then each extra co-author as a
 * `Co-authored-by` trailer. Only the first `Co-authored-by` per email, compared
 * case-insensitively, is kept.
 */
export class CoAuthorTrailers {
  private readonly footers: string[]
  private readonly coAuthors: string[]
  private readonly stripper = new AttributionStripper()

  constructor(props: CoAuthorTrailersProps) {
    const parsed = CoAuthorTrailersPropsSchema.parse(props)
    this.footers = parsed.footers
    this.coAuthors = parsed.coAuthors
  }

  list(): string[] {
    const seen = new Set<string>()
    const kept: string[] = []
    const candidates = [...this.footers, ...this.coAuthors.map((coAuthor) => `Co-authored-by: ${coAuthor}`)]
    for (const line of candidates) {
      if (this.stripper.isAttribution(line)) continue
      const email = CoAuthorTrailers.emailOf(line)
      if (email !== undefined) {
        if (seen.has(email)) continue
        seen.add(email)
      }
      kept.push(line)
    }
    return kept
  }

  /** The lower-cased email a `Co-authored-by` line credits, or `undefined` when the line is not one. */
  static emailOf(line: string): string | undefined {
    return coAuthoredBy.exec(line)?.[1]?.toLowerCase();
  }
}
