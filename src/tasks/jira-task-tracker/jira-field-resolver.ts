import { z } from "zod";

export interface JiraRequester {
  request<T>(method: string, path: string, body?: unknown, params?: Record<string, string | number>): Promise<T>;
}

const JiraFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  schema: z
    .object({
      type: z.string().optional(),
      items: z.string().optional(),
      custom: z.string().optional(),
      system: z.string().optional(),
    })
    .default({}),
});
export type JiraField = z.infer<typeof JiraFieldSchema>;
const JiraFieldsSchema = z.array(JiraFieldSchema);

export interface JiraFieldResolver {
  find(reference: string): Promise<JiraField | undefined>;
}

const JiraFieldCatalogPropsSchema = z.object({
  client: z.custom<JiraRequester>((value) => typeof value === "object" && value !== null),
});
export type JiraFieldCatalogProps = z.input<typeof JiraFieldCatalogPropsSchema>;

/**
 * Looks a Jira field up by id, or failing that by name, among the fields the
 * site lists at `GET /rest/api/3/field`. The list is fetched once per instance.
 * A name shared by several fields resolves to none of them, because guessing
 * which one the project meant would read the wrong content.
 */
export class RestJiraFieldResolver implements JiraFieldResolver {
  private readonly client: JiraRequester;
  private fields: Promise<JiraField[]> | undefined;

  constructor(props: JiraFieldCatalogProps) {
    this.client = JiraFieldCatalogPropsSchema.parse(props).client;
  }

  async find(reference: string): Promise<JiraField | undefined> {
    const fields = await this.list();
    const wanted = reference.trim();
    const byId = fields.find((field) => field.id === wanted);
    if (byId !== undefined) return byId;

    const byName = fields.filter((field) => field.name.toLowerCase() === wanted.toLowerCase());
    return byName.length === 1 ? byName[0] : undefined;
  }

  private list(): Promise<JiraField[]> {
    this.fields ??= this.client
      .request<unknown>("GET", "/field")
      .then((response) => JiraFieldsSchema.parse(response))
      .catch((error: unknown) => {
        this.fields = undefined;
        throw error;
      });

    return this.fields;
  }
}
