import { z } from "zod";
import type { JiraRequester } from "../jira-field-resolver.js";

export interface RequiredField {
  id: string;
  name: string;
}

export interface CreateFieldRequirementsQuery {
  project: string;
  issueTypeId: string;
  supplied: readonly string[];
}

export interface CreateFieldRequirements {
  unfilled(query: CreateFieldRequirementsQuery): Promise<RequiredField[]>;
}

const pageSize = 100;
const alwaysSuppliedFields = ["project", "issuetype", "reporter"];

const CreateMetaFieldSchema = z.object({
  fieldId: z.string(),
  name: z.string(),
  required: z.boolean().default(false),
  hasDefaultValue: z.boolean().default(false),
});
const CreateMetaPageSchema = z.object({
  fields: z.array(CreateMetaFieldSchema).optional(),
  values: z.array(CreateMetaFieldSchema).optional(),
  total: z.number().optional(),
});

const CreateFieldRequirementsPropsSchema = z.object({
  client: z.custom<JiraRequester>((value) => typeof value === "object" && value !== null),
});
export type CreateFieldRequirementsProps = z.input<typeof CreateFieldRequirementsPropsSchema>;

/**
 * Lists the fields a project insists on when a ticket of one issue type is
 * created, reading every page of Jira's create metadata. A field Jira fills in
 * itself (it has a default, or it is the project, issue type or reporter) or
 * that the create request already carries is not left unfilled.
 */
export class JiraCreateFieldRequirements implements CreateFieldRequirements {
  private readonly client: JiraRequester;

  constructor(props: CreateFieldRequirementsProps) {
    this.client = CreateFieldRequirementsPropsSchema.parse(props).client;
  }

  async unfilled(query: CreateFieldRequirementsQuery): Promise<RequiredField[]> {
    const covered = new Set([...alwaysSuppliedFields, ...query.supplied]);
    const fields = await this.listFields(query.project, query.issueTypeId);

    return fields
      .filter((field) => field.required && !field.hasDefaultValue && !covered.has(field.fieldId))
      .map((field) => ({ id: field.fieldId, name: field.name }));
  }

  private async listFields(project: string, issueTypeId: string): Promise<z.infer<typeof CreateMetaFieldSchema>[]> {
    const found: z.infer<typeof CreateMetaFieldSchema>[] = [];

    for (let startAt = 0; ; startAt = found.length) {
      const response = await this.client.request<unknown>(
        "GET",
        `/issue/createmeta/${project}/issuetypes/${issueTypeId}`,
        undefined,
        { startAt, maxResults: pageSize },
      );
      const page = CreateMetaPageSchema.parse(response);
      const entries = (page.fields ?? page.values ?? []).filter(
        (entry) => !found.some((known) => known.fieldId === entry.fieldId),
      );
      found.push(...entries);

      if (entries.length === 0 || page.total === undefined || found.length >= page.total) return found;
    }
  }
}
