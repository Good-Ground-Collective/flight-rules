import type { ReviewerUsageLimit } from './pull-request-signals.schema.js'

const titleLine = /^[ \t]*(?:>[ \t]*)?\*\*Incomplete: Claude usage limit reached\.\*\*/m
const resetsLine = /^[ \t]*(?:>[ \t]*)?\*\*Resets:\*\*[ \t]*(.*?)[ \t]*$/m
const utcTime = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC$/

/** Reads the usage-limit summary the review bot writes into its state comment. When the bot's title wording changes nothing is detected and the verdict counts as an ordinary INCOMPLETE. */
export class ReviewerUsageLimitParser {
  /** The usage limit a state comment reports, or null when its title line is not the bot's usage-limit title. */
  parse(body: string): ReviewerUsageLimit | null {
    if (!titleLine.test(body)) return null

    const value = resetsLine.exec(body)?.[1] ?? ''
    if (value === '' || /^unknown\b/i.test(value)) return { resetsAt: null, resetText: null }

    const utc = utcTime.exec(value)
    if (utc !== null) {
      const time = new Date(`${utc[1]}T${utc[2]}:00.000Z`)
      if (!Number.isNaN(time.getTime())) return { resetsAt: time.toISOString(), resetText: null }
    }
    return { resetsAt: null, resetText: value }
  }
}
