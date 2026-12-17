import { z } from "zod";
import {
  JiraCreateFieldSchema,
  JiraCreateRequirementSchema,
  type JiraCreateField,
  type JiraCreateRequirement,
} from "./jira-field.js";
import type { JiraRequester } from "./jira-requester.js";

const pageSize = 100;

const JiraCreateMetaReaderPropsSchema = z.object({
  requester: z.custom<JiraRequester>(
    (value) => typeof value === "object" && value !== null && "request" in value,
    { message: "expected a Jira requester" },
  ),
  signal: z.custom<AbortSignal>((value) => value instanceof AbortSignal).optional(),
});
export type JiraCreateMetaReaderProps = z.input<typeof JiraCreateMetaReaderPropsSchema>;

export type JiraIssueTypeRef = { id: string; name: string };

type MetaPage<T> = { items: T[]; total: number | undefined };

const IssueTypePageSchema = z
  .object({
    issueTypes: z.array(z.object({ id: z.string(), name: z.string() })),
    total: z.number().optional(),
  })
  .transform((page): MetaPage<JiraIssueTypeRef> => ({ items: page.issueTypes, total: page.total }));

const OfferedFieldPageSchema = z
  .object({ fields: z.array(JiraCreateFieldSchema), total: z.number().optional() })
  .transform((page): MetaPage<JiraCreateField> => ({ items: page.fields, total: page.total }));

const RequirementPageSchema = z
  .object({
    fields: z.array(JiraCreateRequirementSchema).optional(),
    values: z.array(JiraCreateRequirementSchema).optional(),
    total: z.number().optional(),
  })
  .transform((page): MetaPage<JiraCreateRequirement> => ({ items: page.fields ?? page.values ?? [], total: page.total }));

/**
 * Pages through the issue types and the create fields Jira lists under
 * `GET /rest/api/3/issue/createmeta/{project}/issuetypes`. Two readings of a
 * type's fields exist because the readers that need them treat an unusual
 * response differently. `offeredFields` is the strict one used to verify a
 * mapping: the list must be under `fields`, a malformed `schema` is an error,
 * and paging advances by the length of each page. `requirementFields` is the
 * tolerant one used when creating a ticket: the list may be under `fields` or
 * `values`, `schema` is not read, and a field id seen on an earlier page is
 * counted once, with paging advancing by the distinct fields held. Nothing is
 * cached; callers keep what they want to reuse.
 */
export class JiraCreateMetaReader {
  private readonly requester: JiraRequester;
  private readonly signal: AbortSignal | undefined;

  constructor(props: JiraCreateMetaReaderProps) {
    const parsed = JiraCreateMetaReaderPropsSchema.parse(props);
    this.requester = parsed.requester;
    this.signal = parsed.signal;
  }

  issueTypes(path: string): Promise<JiraIssueTypeRef[]> {
    return this.collect(path, IssueTypePageSchema);
  }

  offeredFields(path: string): Promise<JiraCreateField[]> {
    return this.collect(path, OfferedFieldPageSchema);
  }

  requirementFields(path: string): Promise<JiraCreateRequirement[]> {
    return this.collect(path, RequirementPageSchema, (field) => field.fieldId);
  }

  private async collect<T>(
    path: string,
    schema: z.ZodType<MetaPage<T>, unknown>,
    distinctBy?: (item: T) => string,
  ): Promise<T[]> {
    const found: T[] = [];
    let startAt = 0;

    for (;;) {
      const page = schema.parse(await this.fetchPage(path, startAt));

      const taken =
        distinctBy === undefined
          ? page.items
          : page.items.filter((item) => !found.some((known) => distinctBy(known) === distinctBy(item)));
      found.push(...taken);
      startAt = distinctBy === undefined ? startAt + taken.length : found.length;

      if (taken.length === 0 || page.total === undefined || startAt >= page.total) return found;
    }
  }

  private fetchPage(path: string, startAt: number): Promise<unknown> {
    const params = { startAt, maxResults: pageSize };
    return this.signal === undefined
      ? this.requester.request("GET", path, undefined, params)
      : this.requester.request("GET", path, undefined, params, this.signal);
  }
}
