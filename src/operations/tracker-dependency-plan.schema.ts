import { z } from "zod";

export const edgeResult = z.object({
  ticket: z.string(),
  ticketEpic: z.string(),
  blockedBy: z.string(),
  blockerEpic: z.string().nullable(),
  justification: z.string().nullable(),
});
const planTicket = z.object({
  id: z.string(),
  status: z.string(),
  blockedBy: z.array(z.string()),
  repository: z.string().nullable(),
  epicId: z.string().optional(),
});
const dependencyPlan = z.object({
  waves: z.array(z.array(planTicket)),
  cycles: z.array(z.string()),
});
export const TrackerDependencyPlanSchema = dependencyPlan.extend({
  crossEpicEdges: z.array(edgeResult),
  warnings: z.array(z.string()),
});
