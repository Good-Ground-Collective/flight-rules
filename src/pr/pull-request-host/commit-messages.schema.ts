import { z } from 'zod'

/** The `gh api --paginate --slurp` payload of a pull request's commits: one array of commit records per page. */
export const GhCommitMessagesSchema = z.array(z.array(z.object({ commit: z.object({ message: z.string() }) })))
