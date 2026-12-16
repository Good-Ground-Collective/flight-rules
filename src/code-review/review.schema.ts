import { z } from "zod";
import {
  codeReview,
  codeReviewTransport,
  reviewCategories,
  reviewContractVersion as standardsContractVersion,
  reviewSchemaRevision as standardsSchemaRevision,
  reviewSeverities,
} from "@good-ground-collective/agentic-communication-standards";
import { wireInputSchemas } from "./wire-input-schemas.js";

/** Published declarations name the version as a literal type so consumers need not install the standards. */
export const reviewContractVersion: 1 = standardsContractVersion;
export const reviewSchemaRevision: 1 = standardsSchemaRevision;

/**
 * The code-review findings contract belongs to the standards package: every schema and limit below is read
 * from its definitions, and none is restated here. Only the review state and finding record that
 * flight-rules stores are built locally, from those schemas.
 */
const standardsReview = codeReview.schema.in;
const standardsFinding = standardsReview.shape.findings.element.options;
const standardsPriorFinding = standardsReview.shape.prior_findings.element.options;
const standardsActionable = standardsPriorFinding[2].in.shape.updated_finding.unwrap();
const standardsTransportPriorFinding = codeReviewTransport.schema.in.shape.prior_findings.element;

export const ReviewOutcomeSchema = standardsReview.shape.outcome;
export const FindingIdSchema = standardsPriorFinding[0].in.shape.id;
export const HeadShaSchema = standardsReview.shape.head_sha;
export const ReviewPathSchema = standardsFinding[0].in.shape.path;
export const CategorySchema = z.enum(reviewCategories);
export const SeveritySchema = z.enum(reviewSeverities);
export const NewFindingSchema = wireInputSchemas.of(standardsReview.shape.findings.element);
export const ActionableFindingSchema = wireInputSchemas.of(standardsActionable);
const standardsStored = standardsTransportPriorFinding.in.shape.updated_finding.unwrap();
export const StoredFindingSchema = wireInputSchemas.of(standardsStored);
const InformationFindingSchema = wireInputSchemas.of(standardsStored.options[2]);
const PositiveIdSchema =
  standardsPriorFinding[0].in.shape.evidence.element.options[0].in.shape.comment_id;
export const ReviewEvidenceSchema = wireInputSchemas.of(
  standardsPriorFinding[0].in.shape.evidence.element,
);
export const DecisionAnswerSchema = wireInputSchemas.of(
  standardsPriorFinding[0].in.shape.decision.unwrap(),
);
export const PriorFindingSchema = wireInputSchemas.of(standardsReview.shape.prior_findings.element);
export const ReviewSchema = wireInputSchemas.of(codeReview.schema);
export const TransportReviewSchema = wireInputSchemas.of(codeReviewTransport.schema);
export const FindingRecordSchema = z.strictObject({
  v: z.literal(reviewContractVersion),
  schema_revision: z.literal(reviewSchemaRevision),
  finding: ActionableFindingSchema,
  status: z.enum(["open", "resolved", "withdrawn"]),
  evidence: z.array(ReviewEvidenceSchema),
  decision: DecisionAnswerSchema.optional(),
});
export const ReviewStateSchema = z.strictObject({
  v: z.literal(reviewContractVersion),
  schema_revision: z.literal(reviewSchemaRevision),
  sha: HeadShaSchema,
  outcome: ReviewOutcomeSchema,
  records: z.array(
    z.union([
      z.strictObject({
        id: FindingIdSchema,
        status: z.enum(["open", "resolved", "withdrawn"]),
        location: z.union([
          z.strictObject({
            kind: z.literal("review_comment"),
            comment_id: PositiveIdSchema,
          }),
          z.strictObject({
            kind: z.literal("review_body"),
            review_id: PositiveIdSchema,
          }),
        ]),
      }),
      z.strictObject({
        id: FindingIdSchema,
        status: z.literal("informational"),
        fingerprint: z.string().min(1),
        finding: InformationFindingSchema.optional(),
      }),
    ]),
  ),
});

export type Review = z.infer<typeof ReviewSchema>;
export type Severity = z.infer<typeof SeveritySchema>;
export type NewFinding = z.infer<typeof NewFindingSchema>;
export type ActionableFinding = z.infer<typeof ActionableFindingSchema>;
export type StoredFinding = z.infer<typeof StoredFindingSchema>;
export type ReviewEvidence = z.infer<typeof ReviewEvidenceSchema>;
export type DecisionAnswer = z.infer<typeof DecisionAnswerSchema>;
export type FindingRecord = z.infer<typeof FindingRecordSchema>;
export type ReviewState = z.infer<typeof ReviewStateSchema>;
export type ReviewOutcome = z.infer<typeof ReviewOutcomeSchema>;
export type PriorFinding = z.infer<typeof PriorFindingSchema>;
