import { describe, expect, it } from "vitest";
import type { JiraField } from "../../jira-field-resolver.js";
import { mappedFieldValueEncoder } from "../mapped-field-value-encoder.js";

const field = (schema: JiraField["schema"]): JiraField => ({ id: "customfield_90001", name: "Sample", schema });

describe("SchemaMappedFieldValueEncoder", () => {
  it("encodes a system environment field as an Atlassian document", () => {
    const encoded = mappedFieldValueEncoder.encode(field({ type: "string", system: "environment" }), "Staging");

    expect(encoded?.value).toMatchObject({ type: "doc", version: 1 });
  });

  it("encodes a string field with no custom type as a plain string", () => {
    expect(mappedFieldValueEncoder.encode(field({ type: "string" }), "Plain words")).toEqual({ value: "Plain words" });
  });

  it("does not encode an option field", () => {
    expect(mappedFieldValueEncoder.encode(field({ type: "option" }), "High")).toBeUndefined();
  });

  it("encodes empty text as a cleared field", () => {
    expect(mappedFieldValueEncoder.encode(field({ type: "string" }), "")).toEqual({ value: null });
  });

  it("describes an array-of-option field by its type and items", () => {
    expect(mappedFieldValueEncoder.describeUnwritable(field({ type: "array", items: "option" }))).toBe(
      '"Sample" (customfield_90001) is a array of option field, which flight-rules reads but does not write',
    );
  });

  it("writes text fields and the system environment field", () => {
    expect(mappedFieldValueEncoder.writes(field({ type: "string", custom: "com.atlassian.jira.plugin.system.customfieldtypes:textarea" }))).toBe(true);
    expect(mappedFieldValueEncoder.writes(field({ type: "string", custom: "com.atlassian.jira.plugin.system.customfieldtypes:textfield" }))).toBe(true);
    expect(mappedFieldValueEncoder.writes(field({ type: "string", system: "environment" }))).toBe(true);
  });

  it("does not write an option field", () => {
    expect(mappedFieldValueEncoder.writes(field({ type: "option" }))).toBe(false);
  });
});
