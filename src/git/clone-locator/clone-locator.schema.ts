import { z } from 'zod'

/** Where a repository's local main checkout is, or why it cannot be named. */
export const CloneLocationSchema = z.object({
  repository: z.string().describe('The owner/repo that was looked up'),
  status: z
    .enum(['found', 'missing', 'ambiguous'])
    .describe('found: exactly one clone; missing: none; ambiguous: several clones, or a configured path that is not a clone of the repository'),
  paths: z.array(z.string()).describe('Absolute paths of the matching clones, or the configured path that did not match'),
  reason: z.string().optional().describe('Why a configured path was not trusted'),
})

export type CloneLocation = z.output<typeof CloneLocationSchema>
