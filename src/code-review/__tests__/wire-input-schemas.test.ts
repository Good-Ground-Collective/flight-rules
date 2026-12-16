import {
  codeReview,
  codeReviewTransport,
} from "@good-ground-collective/agentic-communication-standards";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ReviewSchema, TransportReviewSchema } from "../review.schema.js";
import { wireInputSchemas } from "../wire-input-schemas.js";
import { UnsupportedWireSchemaError } from "../wire-input-schemas-errors.js";

const sha = "a".repeat(40);
const review = {
  contract_version: 1,
  schema_revision: 1,
  head_sha: sha,
  review_complete: true,
  summary: "Reviewed.",
  outcome: "APPROVED",
  outcome_reason: "Nothing blocks.",
  remaining_risk: "None.",
  findings: [],
  prior_findings: [
    {
      id: "f-0123456789",
      status: "resolved",
      reason: "Fixed.",
      evidence: [{ kind: "code", commit_sha: sha, path: "src/a.ts", line: 3 }],
    },
  ],
};

describe("review wire schema read from the standards", () => {
  it("keeps the wire keys at every depth, which the standards schema renames", () => {
    expect(ReviewSchema.parse(review)).toEqual(review);
    expect(codeReview.schema.parse(review)).toHaveProperty("priorFindings");
  });

  it("accepts and rejects what the standards schema does", () => {
    const unknownField = { ...review, surprise: true };
    const shortSha = { ...review, head_sha: "abc" };
    for (const candidate of [review, unknownField, shortSha]) {
      expect(ReviewSchema.safeParse(candidate).success).toBe(
        codeReview.schema.safeParse(candidate).success,
      );
    }
  });
});

const renamed = z.object({ a_b: z.string() }).transform((value) => ({ aB: value.a_b }));
const wrappers: Record<string, z.ZodType> = {
  nullable: z.nullable(renamed),
  default: renamed.default({ aB: "v" }),
  record: z.record(z.string(), renamed),
  intersection: z.intersection(z.object({ a: z.string() }), renamed),
  tuple: z.tuple([renamed]),
  lazy: z.lazy(() => renamed),
  catchall: z.object({}).catchall(renamed),
  rest: z.tuple([z.string()], renamed),
};

describe("wire input rebuilding", () => {
  it.each(Object.entries(wrappers))("refuses a pipe nested in a %s wrapper", (_name, schema) => {
    expect(() => wireInputSchemas.of(schema)).toThrow(UnsupportedWireSchemaError);
    expect(() => wireInputSchemas.of(schema)).toThrow(/rebuild\(\) does not handle/);
  });

  it("keeps the pipes out of the review schemas it rebuilds", () => {
    const pipes = (schema: z.core.$ZodType, seen = new Set<z.core.$ZodType>()): number => {
      const def: Record<string, unknown> = { ...schema._zod.def };
      if (schema instanceof z.ZodPipe) return 1;
      if (seen.has(schema)) return 0;
      seen.add(schema);
      const children = [
        def.innerType,
        def.element,
        def.left,
        def.right,
        def.keyType,
        def.valueType,
        def.catchall,
        def.rest,
      ]
        .concat(
          Array.isArray(def.options) ? def.options : [],
          Array.isArray(def.items) ? def.items : [],
        )
        .concat(schema instanceof z.ZodObject ? Object.values(schema.shape) : [])
        .concat(schema instanceof z.ZodLazy ? [schema.unwrap()] : [])
        .filter((child): child is z.core.$ZodType => typeof child === "object" && child !== null);
      return children.reduce((total, child) => total + pipes(child, seen), 0);
    };
    expect(pipes(ReviewSchema)).toBe(0);
    expect(pipes(TransportReviewSchema)).toBe(0);
  });
});

describe("variants picked from the standards unions", () => {
  const literal = (schema: z.ZodType): unknown => {
    const def: Record<string, unknown> = { ...schema._zod.def };
    return def.values;
  };
  const priorFinding = codeReview.schema.in.shape.prior_findings.element.options;
  const stored =
    codeReviewTransport.schema.in.shape.prior_findings.element.in.shape.updated_finding.unwrap();

  it("picks the resolved and still_open prior findings by status", () => {
    expect(literal(priorFinding[0].in.shape.status)).toEqual(["resolved"]);
    expect(literal(priorFinding[2].in.shape.status)).toEqual(["still_open"]);
  });

  it("picks the praise labels as the informational stored finding", () => {
    expect(Object.values(stored.options[2].in.shape.label.def.entries)).toEqual([
      "praise",
      "note",
      "thought",
    ]);
  });

  it("picks the github_comment evidence by kind", () => {
    const evidence = priorFinding[0].in.shape.evidence.element.options[0];
    expect(literal(evidence.in.shape.kind)).toEqual(["github_comment"]);
  });
});
