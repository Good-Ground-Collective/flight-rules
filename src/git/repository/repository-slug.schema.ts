import { z } from 'zod'

/** A repository named as `owner/repo`. */
export const RepositorySlugSchema = z
  .string()
  .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'expected "owner/repo"')
  .describe('Repository as owner/repo, e.g. acme/widget')
