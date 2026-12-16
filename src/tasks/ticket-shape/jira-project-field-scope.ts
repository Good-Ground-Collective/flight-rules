import { z } from "zod";
import { JiraCreateFieldSchema, type JiraCreateField } from "./jira-field.js";
import type { JiraRequester } from "./jira-requester.js";

const pageSize = 100;

const JiraProjectFieldScopePropsSchema = z.object({
  requester: z.custom<JiraRequester>(
    (value) => typeof value === "object" && value !== null && "request" in value,
    { message: "expected a Jira requester" },
  ),
});
export type JiraProjectFieldScopeProps = z.input<typeof JiraProjectFieldScopePropsSchema>;

const IssueTypePageSchema = z
  .object({
    issueTypes: z.array(z.object({ id: z.string(), name: z.string() })),
    total: z.number().optional(),
  })
  .transform((page) => ({ items: page.issueTypes, total: page.total }));

const CreateFieldPageSchema = z
  .object({ fields: z.array(JiraCreateFieldSchema), total: z.number().optional() })
  .transform((page) => ({ items: page.fields, total: page.total }));

export type JiraProjectFields = {
  fields: Map<string, JiraCreateField>;
  unknownIssueTypes: string[];
};

/**
 * The fields a Jira project accepts, read from
 * `GET /rest/api/3/issue/createmeta/{project}/issuetypes/{type}` for each
 * issue type a mapping covers (every type of the project when the mapping
 * lists none). A field on any of those types counts as available.
 */
export class JiraProjectFieldScope {
  private readonly requester: JiraRequester;

  constructor(props: JiraProjectFieldScopeProps) {
    this.requester = JiraProjectFieldScopePropsSchema.parse(props).requester;
  }

  async fieldsFor(project: string, issueTypes: string[] | undefined): Promise<JiraProjectFields> {
    const base = `/issue/createmeta/${encodeURIComponent(project)}/issuetypes`;
    const available = await this.pages(base, IssueTypePageSchema);

    const wanted = issueTypes ?? available.map((type) => type.id);
    const result: JiraProjectFields = { fields: new Map(), unknownIssueTypes: [] };

    for (const reference of wanted) {
      const needle = reference.trim().toLowerCase();
      const match = available.find(
        (type) => type.id === reference.trim() || type.name.toLowerCase() === needle,
      );
      if (match === undefined) {
        result.unknownIssueTypes.push(reference);
        continue;
      }

      for (const field of await this.pages(`${base}/${encodeURIComponent(match.id)}`, CreateFieldPageSchema)) {
        if (!result.fields.has(field.fieldId)) result.fields.set(field.fieldId, field);
      }
    }

    return result;
  }

  private async pages<T>(
    path: string,
    schema: z.ZodType<{ items: T[]; total: number | undefined }, unknown>,
  ): Promise<T[]> {
    const items: T[] = [];
    let startAt = 0;

    for (;;) {
      const page = schema.parse(
        await this.requester.request("GET", path, undefined, { startAt, maxResults: pageSize }),
      );
      items.push(...page.items);
      startAt += page.items.length;
      if (page.items.length === 0 || page.total === undefined || startAt >= page.total) return items;
    }
  }
}
