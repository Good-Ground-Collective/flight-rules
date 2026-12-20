import { z } from 'zod'

/** The `gh pr view --json commits` payload reduced to each commit's message headline and body. */
export const GhCommitHeadlinesSchema = z.object({
  commits: z.array(z.object({ messageHeadline: z.string(), messageBody: z.string().default('') })),
})
