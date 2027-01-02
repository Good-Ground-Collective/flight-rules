import { z } from "zod";

/** An Atlassian site's cloud id, which addresses the site on Atlassian's gateway. */
export const JiraCloudIdSchema = z.guid("jiraCloudId is not a valid cloud id; https://<jiraHost>/_edge/tenant_info shows it");
