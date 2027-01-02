import { z } from "zod";
import type { TicketShapeStore } from "../ticket-shape/ticket-shape-store.js";

/** What {@link JiraTaskTracker} is built from. Keys it does not know are dropped, so a caller may pass a wider object. */
export const JiraTaskTrackerPropsSchema = z.object({
  host: z.string(),
  email: z.string(),
  token: z.string(),
  project: z.string(),
  jpdProject: z.string().optional(),
  confluenceSpaceKey: z.string().optional(),
  ticketShapes: z
    .custom<TicketShapeStore>((value) => typeof value === "object" && value !== null)
    .optional(),
});
