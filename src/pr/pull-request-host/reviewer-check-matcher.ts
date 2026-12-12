/**
 * The policy names the reviewer by login, not by check, so a check is treated as the reviewer's own when its name
 * mentions "review" or the reviewer login; a skipped review job must never pass for a review.
 */
export class ReviewerCheckMatcher {
  matches(name: string, reviewer: string | undefined): boolean {
    const lower = name.toLowerCase()
    if (lower.includes('review')) return true
    return this.mentionsLogin(lower, reviewer)
  }

  /** Stricter than `matches`: "review" must not follow a letter, so a `preview` check is not the reviewer's. */
  matchesReviewerRun(name: string, reviewer: string | undefined): boolean {
    const lower = name.toLowerCase()
    return /(^|[^a-z])review/.test(lower) || this.mentionsLogin(lower, reviewer)
  }

  private mentionsLogin(lower: string, reviewer: string | undefined): boolean {
    const login = reviewer?.toLowerCase().replace(/\[bot\]$/, '')
    return login !== undefined && login !== '' && lower.includes(login)
  }
}
