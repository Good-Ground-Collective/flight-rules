import { z } from "zod";
import { JiraCloudIdSchema } from "../../../tasks/jira-task-tracker/jira-cloud-id.schema.js";
import { ServiceAddressSchema } from "../service-address.schema.js";

export const AtlassianSiteDirectoryPropsSchema = z.object({
  sitesUrl: ServiceAddressSchema,
  timeoutMs: z.int().positive().max(60_000).describe("How long the list is waited for"),
});

export type AtlassianSiteDirectoryProps = z.input<typeof AtlassianSiteDirectoryPropsSchema>;

/** Classic scopes read `read:jira-work`, granular ones `read:issue:jira`. Jira Service Management's are neither. */
const jiraScope = /^[a-z]+:jira-[a-z-]+$|:jira(-software)?$/;

/** Classic scopes read `read:confluence-content.all`, granular ones `read:page:confluence`. */
const confluenceScope = /^[a-z]+:confluence-[a-z.-]+$|:confluence$/;

/** Atlassian's list, which can name one site several times, once per product's scopes. */
export const AccessibleResourcesSchema = z
  .array(
    z.object({
      id: JiraCloudIdSchema,
      url: z.url(),
      name: z.string(),
      scopes: z.array(z.string()),
    }),
  )
  .transform((resources) =>
    [...Map.groupBy(resources, (resource) => resource.id).values()].flatMap((entries) => {
      const scopes = entries.flatMap((entry) => entry.scopes);
      if (!scopes.some((scope) => jiraScope.test(scope))) return [];

      const confluence = scopes.some((scope) => confluenceScope.test(scope));
      return entries.slice(0, 1).map(({ id, url, name }) => ({ host: new URL(url).host, cloudId: id, name, confluence }));
    }),
  );
