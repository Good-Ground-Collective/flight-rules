import { z } from "zod";
import { JiraFieldResolver as SiteFieldResolver } from "../ticket-shape/jira-field-resolver.js";
import type { JiraField as SiteField } from "../ticket-shape/jira-field.js";

export interface JiraRequester {
  request<T>(method: string, path: string, body?: unknown, params?: Record<string, string | number>): Promise<T>;
}

export type JiraField = Omit<SiteField, "schema"> & { schema: NonNullable<SiteField["schema"]> };

export interface JiraFieldResolver {
  find(reference: string): Promise<JiraField | undefined>;
}

const JiraFieldCatalogPropsSchema = z.object({
  client: z.custom<JiraRequester>((value) => typeof value === "object" && value !== null),
});
export type JiraFieldCatalogProps = z.input<typeof JiraFieldCatalogPropsSchema>;

/**
 * Looks a mapped Jira field up by id, or failing that by name, for reads and
 * writes of tickets. A name shared by several fields resolves to none of them,
 * because guessing which one the project meant would read the wrong content.
 * A field Jira lists without a schema is given an empty one, and a failed read
 * of the field list is retried on the next lookup.
 */
export class RestJiraFieldResolver implements JiraFieldResolver {
  private readonly resolver: SiteFieldResolver;

  constructor(props: JiraFieldCatalogProps) {
    const parsed = JiraFieldCatalogPropsSchema.parse(props);
    this.resolver = new SiteFieldResolver({ requester: parsed.client, retryAfterFailure: true });
  }

  async find(reference: string): Promise<JiraField | undefined> {
    const resolution = await this.resolver.resolve(reference);
    if (resolution.kind !== "found") return undefined;

    return { ...resolution.field, schema: resolution.field.schema ?? {} };
  }
}
