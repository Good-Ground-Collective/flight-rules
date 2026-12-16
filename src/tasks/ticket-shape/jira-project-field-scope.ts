import { z } from "zod";
import { JiraCreateFieldSchema, type JiraCreateField } from "./jira-field.js";
import type { JiraIssueTypeFields, JiraProjectFields } from "./jira-project-fields.js";
import type { JiraRequester } from "./jira-requester.js";

const pageSize = 100;

const JiraProjectFieldScopePropsSchema = z.object({
  requester: z.custom<JiraRequester>(
    (value) => typeof value === "object" && value !== null && "request" in value,
    { message: "expected a Jira requester" },
  ),
  signal: z.custom<AbortSignal>((value) => value instanceof AbortSignal).optional(),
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

type JiraIssueTypeRef = { id: string; name: string };

/**
 * The fields a Jira project accepts, read from
 * `GET /rest/api/3/issue/createmeta/{project}/issuetypes/{type}` for each
 * issue type a mapping covers (every type of the project when the mapping
 * lists none). `fields` is the union across those types; `issueTypes` keeps each
 * type apart so a caller can require a field on every listed type. Each
 * project's issue type list and each type's field list is read once per
 * instance.
 */
export class JiraProjectFieldScope {
  private readonly requester: JiraRequester;
  private readonly signal: AbortSignal | undefined;
  private readonly issueTypeLists = new Map<string, Promise<JiraIssueTypeRef[]>>();
  private readonly createFieldLists = new Map<string, Promise<JiraCreateField[]>>();

  constructor(props: JiraProjectFieldScopeProps) {
    const parsed = JiraProjectFieldScopePropsSchema.parse(props);
    this.requester = parsed.requester;
    this.signal = parsed.signal;
  }

  async fieldsFor(project: string, issueTypes: string[] | undefined): Promise<JiraProjectFields> {
    const base = `/issue/createmeta/${encodeURIComponent(project)}/issuetypes`;
    const available = await this.issueTypesOf(project, base);

    const wanted = issueTypes ?? available.map((type) => type.id);
    const result: JiraProjectFields = { fields: new Map(), issueTypes: [], unknownIssueTypes: [] };

    for (const reference of wanted) {
      const needle = reference.trim().toLowerCase();
      const match = available.find(
        (type) => type.id === reference.trim() || type.name.toLowerCase() === needle,
      );
      if (match === undefined) {
        result.unknownIssueTypes.push(reference);
        continue;
      }

      const onType: JiraIssueTypeFields = { name: match.name, fields: new Map() };
      for (const field of await this.createFieldsOf(project, match.id, base)) {
        onType.fields.set(field.fieldId, field);
        if (!result.fields.has(field.fieldId)) result.fields.set(field.fieldId, field);
      }
      result.issueTypes.push(onType);
    }

    return result;
  }

  private issueTypesOf(project: string, base: string): Promise<JiraIssueTypeRef[]> {
    const key = project.toLowerCase();
    let list = this.issueTypeLists.get(key);
    if (list === undefined) {
      list = this.pages(base, IssueTypePageSchema);
      this.issueTypeLists.set(key, list);
    }
    return list;
  }

  private createFieldsOf(project: string, typeId: string, base: string): Promise<JiraCreateField[]> {
    const key = `${project.toLowerCase()}\u0000${typeId}`;
    let list = this.createFieldLists.get(key);
    if (list === undefined) {
      list = this.pages(`${base}/${encodeURIComponent(typeId)}`, CreateFieldPageSchema);
      this.createFieldLists.set(key, list);
    }
    return list;
  }

  private async pages<T>(
    path: string,
    schema: z.ZodType<{ items: T[]; total: number | undefined }, unknown>,
  ): Promise<T[]> {
    const items: T[] = [];
    let startAt = 0;

    for (;;) {
      const page = schema.parse(
        await this.requester.request("GET", path, undefined, { startAt, maxResults: pageSize }, this.signal),
      );
      items.push(...page.items);
      startAt += page.items.length;
      if (page.items.length === 0 || page.total === undefined || startAt >= page.total) return items;
    }
  }
}
