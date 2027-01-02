import { z } from "zod";
import { JiraCloudIdSchema } from "../../jira-task-tracker/jira-cloud-id.schema.js";

export const JiraCloudIdCheckPropsSchema = z.object({
  host: z.string().min(1).describe("The Jira site's own address."),
  cloudId: JiraCloudIdSchema.describe("The cloud id requests are sent to."),
  timeoutMs: z.int().positive().max(60_000),
});

export type JiraCloudIdCheckProps = z.input<typeof JiraCloudIdCheckPropsSchema>;

/** A site's answer about itself. */
export const JiraTenantInfoSchema = z.object({ cloudId: JiraCloudIdSchema });
