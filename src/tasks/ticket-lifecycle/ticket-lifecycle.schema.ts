import { z } from 'zod'

export const TicketLifecycleEventSchema = z.enum(['started', 'pr-opened', 'merged'])
export type TicketLifecycleEvent = z.infer<typeof TicketLifecycleEventSchema>

export const TicketAdvanceResultSchema = z.object({
  id: z.string(),
  event: TicketLifecycleEventSchema,
  outcome: z.enum(['moved', 'unchanged', 'failed']),
  from: z.string().nullable().describe('The status read before any move; null when it could not be read.'),
  moved: z.array(z.string()).describe('Statuses the ticket was moved through, in order.'),
  reason: z.string().nullable().describe('Why nothing moved, or why a move failed.'),
})
export type TicketAdvanceResult = z.infer<typeof TicketAdvanceResultSchema>
