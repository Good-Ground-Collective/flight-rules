import { z } from "zod";
import {
  ApiTokenJiraConnectionSchema,
  NoAccessTokenSchema,
  OAuthJiraConnectionSchema,
} from "./jira-connection/jira-connection.schema.js";
import type { TicketShapeStore } from "../ticket-shape/ticket-shape-store.js";
import { ReporterAccountIdSchema } from "../task-tracker/reporter-account-id.schema.js";

const projectShape = {
  project: z.string(),
  jpdProject: z.string().optional(),
  confluenceSpaceKey: z.string().optional(),
  ticketShapes: z
    .custom<TicketShapeStore>((value) => typeof value === "object" && value !== null)
    .optional(),
  defaultReporter: ReporterAccountIdSchema.optional(),
};

export const ApiTokenJiraTaskTrackerPropsSchema = z.object({
  ...ApiTokenJiraConnectionSchema.shape,
  ...projectShape,
});

export const OAuthJiraTaskTrackerPropsSchema = z.object({
  ...OAuthJiraConnectionSchema.shape,
  ...projectShape,
});

/** What {@link JiraTaskTracker} is built from. Keys it does not know are dropped, so a caller may pass a wider object. */
export const JiraTaskTrackerPropsSchema = z.union([
  OAuthJiraTaskTrackerPropsSchema,
  NoAccessTokenSchema.pipe(ApiTokenJiraTaskTrackerPropsSchema),
]);
