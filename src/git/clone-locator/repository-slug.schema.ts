import { z } from 'zod'

/** A repository named as `owner/repo`. */
export const RepositorySlugSchema = z
  .string()
  .regex(/^[^/\s=]+\/[^/\s=]+$/, 'expected owner/repo')
  .describe('Repository as owner/repo, e.g. acme/widget')
