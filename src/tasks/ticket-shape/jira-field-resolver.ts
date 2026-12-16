import { z } from "zod";
import { JiraFieldListSchema, type JiraField } from "./jira-field.js";
import type { JiraRequester } from "./jira-requester.js";

const JiraFieldResolverPropsSchema = z.object({
  requester: z.custom<JiraRequester>(
    (value) => typeof value === "object" && value !== null && "request" in value,
    { message: "expected a Jira requester" },
  ),
  signal: z.custom<AbortSignal>((value) => value instanceof AbortSignal).optional(),
});
export type JiraFieldResolverProps = z.input<typeof JiraFieldResolverPropsSchema>;

export type JiraFieldResolution =
  | { kind: "found"; field: JiraField }
  | { kind: "missing" }
  | { kind: "ambiguous"; fields: JiraField[] };

/**
 * Turns the field id or field name a mapping uses into the Jira field it
 * names, from `GET /rest/api/3/field`. An id wins over a name; names compare
 * case-insensitively and a name shared by several fields is ambiguous. The
 * field list is read once per instance.
 */
export class JiraFieldResolver {
  private readonly requester: JiraRequester;
  private readonly signal: AbortSignal | undefined;
  private fields: Promise<JiraField[]> | undefined;

  constructor(props: JiraFieldResolverProps) {
    const parsed = JiraFieldResolverPropsSchema.parse(props);
    this.requester = parsed.requester;
    this.signal = parsed.signal;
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
    this.fields ??= this.requester
      .request("GET", "/field", undefined, undefined, this.signal)
      .then((body) => JiraFieldListSchema.parse(body));
    return this.fields;
  }
}
