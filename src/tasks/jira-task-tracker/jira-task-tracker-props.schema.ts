import { z } from "zod";
import { ApiTokenJiraConnectionSchema } from "./jira-connection/jira-connection.schema.js";
import type { TicketShapeStore } from "../ticket-shape/ticket-shape-store.js";

/** What {@link JiraTaskTracker} is built from. Keys it does not know are dropped, so a caller may pass a wider object. */
export const JiraTaskTrackerPropsSchema = z.object({
  ...ApiTokenJiraConnectionSchema.shape,
  project: z.string(),
  jpdProject: z.string().optional(),
  confluenceSpaceKey: z.string().optional(),
  ticketShapes: z
    .custom<TicketShapeStore>((value) => typeof value === "object" && value !== null)
    .optional(),
});
