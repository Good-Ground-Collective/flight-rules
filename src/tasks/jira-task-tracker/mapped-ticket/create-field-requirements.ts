import { z } from "zod";
import { JiraCreateMetaReader } from "../../ticket-shape/jira-create-meta-reader.js";
import { JiraRequesterSchema } from "../../ticket-shape/jira-requester.schema.js";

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

const alwaysSuppliedFields = ["project", "issuetype", "reporter"];

const CreateFieldRequirementsPropsSchema = z.object({
  client: JiraRequesterSchema,
});
export type CreateFieldRequirementsProps = z.input<typeof CreateFieldRequirementsPropsSchema>;

/**
 * Lists the fields a project insists on when a ticket of one issue type is
 * created, reading every page of Jira's create metadata. A field Jira fills in
 * itself (it has a default, or it is the project, issue type or reporter) or
 * that the create request already carries is not left unfilled. A reporter the
 * request names may still be dropped, when Jira refuses it.
 */
export class JiraCreateFieldRequirements implements CreateFieldRequirements {
  private readonly reader: JiraCreateMetaReader;

  constructor(props: CreateFieldRequirementsProps) {
    this.reader = new JiraCreateMetaReader({ requester: CreateFieldRequirementsPropsSchema.parse(props).client });
  }

  async unfilled(query: CreateFieldRequirementsQuery): Promise<RequiredField[]> {
    const covered = new Set([...alwaysSuppliedFields, ...query.supplied]);
    const fields = await this.reader.requirementFields(
      `/issue/createmeta/${query.project}/issuetypes/${query.issueTypeId}`,
    );

    return fields
      .filter((field) => field.required && !field.hasDefaultValue && !covered.has(field.fieldId))
      .map((field) => ({ id: field.fieldId, name: field.name }));
  }
}
