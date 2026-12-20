import { z } from 'zod'

/** The `message` GitHub puts in the JSON body of an Update branch reply; undefined when the body is not JSON or has none. */
export const UpdateBranchResponseSchema = z
  .string()
  .transform((body) => {
    try {
      return JSON.parse(body)
    } catch {
      return undefined
    }
  })
  .pipe(z.object({ message: z.string().min(1) }).transform((parsed) => parsed.message))
