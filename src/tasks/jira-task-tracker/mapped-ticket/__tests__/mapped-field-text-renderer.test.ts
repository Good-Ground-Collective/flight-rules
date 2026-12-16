import { describe, expect, it } from "vitest";
import type { JiraField } from "../../jira-field-resolver.js";
import { mappedFieldTextRenderer } from "../mapped-field-text-renderer.js";

const field = (schema: JiraField["schema"]): JiraField => ({ id: "customfield_90001", name: "Sample", schema });
const doc = (text: string) => ({
  version: 1,
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("SchemaMappedFieldTextRenderer", () => {
  it.each([
    ["rich text", { type: "string" }, doc("Hello"), "Hello"],
    ["plain text", { type: "string" }, "plain words", "plain words"],
    ["select", { type: "option" }, { value: "High", id: "1" }, "High"],
    ["multi-select", { type: "array", items: "option" }, [{ value: "Web" }, { value: "iOS" }], "Web, iOS"],
    ["date", { type: "date" }, "2026-03-04", "2026-03-04"],
    ["datetime", { type: "datetime" }, "2026-03-04T10:20:30.000+0000", "2026-03-04"],
    ["url", { type: "string", custom: "com.atlassian.jira.plugin.system.customfieldtypes:url" }, "https://example.test/a", "[https://example.test/a](https://example.test/a)"],
    ["user", { type: "user" }, { accountId: "acct-1", displayName: "Sample Person" }, "Sample Person"],
    ["number", { type: "number" }, 42.5, "42.5"],
  ])("renders a %s field", (_name, schema, value, expected) => {
    const rendered = mappedFieldTextRenderer.render(field(schema), value);

    expect(rendered.text).toContain(expected);
    expect(rendered.unsupportedType).toBeUndefined();
  });

  it("renders a rich text field as markdown, not as ADF", () => {
    expect(mappedFieldTextRenderer.render(field({ type: "string" }), doc("Hello")).text).toBe("Hello");
  });

  it("reads an absent value as empty text", () => {
    expect(mappedFieldTextRenderer.render(field({ type: "string" }), null)).toEqual({ text: "" });
  });

  it("shows the raw value of an unsupported type and names the type", () => {
    const rendered = mappedFieldTextRenderer.render(
      field({ type: "array", items: "version" }),
      [{ name: "1.0" }],
    );

    expect(rendered).toEqual({ text: '[{"name":"1.0"}]', unsupportedType: "array of version" });
  });

  it.each([
    ["an unsupported item type", { type: "array", items: "string" }],
    ["an option list", { type: "array", items: "option" }],
  ])("reads an empty list of %s as empty text with no warning", (_name, schema) => {
    expect(mappedFieldTextRenderer.render(field(schema), [])).toEqual({ text: "" });
  });

  it("lowers headings in plain text so none is at level 1 or 2, outside code fences", () => {
    const text = "# One\n## Two\n```\n# keep\n```\n###### Six";

    expect(mappedFieldTextRenderer.render(field({ type: "string" }), text).text).toBe("### One\n#### Two\n```\n# keep\n```\n###### Six");
  });
});
