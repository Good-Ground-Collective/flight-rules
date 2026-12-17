import { z } from "zod";
import { JiraFieldListSchema, JiraTypedFieldListSchema, type JiraField } from "./jira-field.js";
import type { JiraFieldResolution } from "./jira-field-resolution.js";
import type { JiraRequester } from "./jira-requester.js";

const SiteJiraFieldResolverPropsSchema = z.object({
  requester: z.custom<JiraRequester>(
    (value) => typeof value === "object" && value !== null && "request" in value,
    { message: "expected a Jira requester" },
  ),
  signal: z.custom<AbortSignal>((value) => value instanceof AbortSignal).optional(),
  requireFieldTypes: z
    .boolean()
    .default(false)
    .describe("Reject a site field list in which any field reports a schema without a type"),
  retryAfterFailure: z
    .boolean()
    .default(false)
    .describe("Read the field list again on the next lookup after a read failed, instead of keeping the failure"),
});
export type SiteJiraFieldResolverProps = z.input<typeof SiteJiraFieldResolverPropsSchema>;

/**
 * Turns the field id or field name a mapping uses into the Jira field it
 * names, from `GET /rest/api/3/field`. An id wins over a name; names compare
 * case-insensitively and a name shared by several fields is ambiguous, with
 * every matching field returned. The field list is read once per instance;
 * a failed read is kept unless `retryAfterFailure` is set.
 */
export class SiteJiraFieldResolver {
  private readonly requester: JiraRequester;
  private readonly signal: AbortSignal | undefined;
  private readonly requireFieldTypes: boolean;
  private readonly retryAfterFailure: boolean;
  private fields: Promise<JiraField[]> | undefined;

  constructor(props: SiteJiraFieldResolverProps) {
    const parsed = SiteJiraFieldResolverPropsSchema.parse(props);
    this.requester = parsed.requester;
    this.signal = parsed.signal;
    this.requireFieldTypes = parsed.requireFieldTypes;
    this.retryAfterFailure = parsed.retryAfterFailure;
  }

  async resolve(reference: string): Promise<JiraFieldResolution> {
    const fields = await this.allFields();
    const wanted = reference.trim();

    const byId = fields.find((field) => field.id === wanted);
    if (byId !== undefined) return { kind: "found", field: byId };

    const byName = fields.filter((field) => field.name.toLowerCase() === wanted.toLowerCase());
    const [only] = byName;
    if (only === undefined) return { kind: "missing" };
    return byName.length === 1 ? { kind: "found", field: only } : { kind: "ambiguous", fields: byName };
  }

  private allFields(): Promise<JiraField[]> {
    this.fields ??= this.readFields().catch((error: unknown) => {
      if (this.retryAfterFailure) this.fields = undefined;
      throw error;
    });
    return this.fields;
  }

  private async readFields(): Promise<JiraField[]> {
    const body =
      this.signal === undefined
        ? await this.requester.request("GET", "/field")
        : await this.requester.request("GET", "/field", undefined, undefined, this.signal);

    return this.requireFieldTypes ? JiraTypedFieldListSchema.parse(body) : JiraFieldListSchema.parse(body);
  }
}
