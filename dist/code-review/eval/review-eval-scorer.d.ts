import { z } from "zod";
import type { EvalCaseInput } from "./eval-case.schema.js";
import type { Judge } from "./judge.js";
import type { Review } from "../review.schema.js";
declare const ReviewEvalScorerPropsSchema: z.ZodObject<{
    judge: z.ZodCustom<Judge, Judge>;
    lineWindow: z.ZodDefault<z.ZodNumber>;
}, z.core.$strict>;
declare const RunMetaSchema: z.ZodObject<{
    cost_usd: z.ZodNumber;
    duration_ms: z.ZodNumber;
}, z.core.$strict>;
export type ReviewEvalScorerProps = z.input<typeof ReviewEvalScorerPropsSchema>;
export type RunMeta = z.infer<typeof RunMetaSchema>;
export interface IssueMatch {
    issue_id: string;
    finding_index: number;
    reason: string;
}
export interface CaseScore {
    dataset: string;
    case_id: string;
    exhaustive: boolean;
    issue_count: number;
    matches: IssueMatch[];
    missed_issue_ids: string[];
    unmatched_finding_indexes: number[];
    recall?: number;
    precision?: number;
    cost_usd: number;
    duration_ms: number;
}
export interface MetricSummary {
    mean: number;
    stddev: number;
}
export interface CaseAggregate {
    dataset: string;
    case_id: string;
    runs: number;
    recall?: MetricSummary;
    union_recall?: number;
    precision?: MetricSummary;
    cost_usd: MetricSummary;
    duration_ms: MetricSummary;
}
export interface AggregateReport {
    cases: CaseAggregate[];
    overall: {
        runs: number;
        recall?: MetricSummary;
        union_recall?: number;
        precision?: MetricSummary;
        cost_usd?: MetricSummary;
        duration_ms?: MetricSummary;
    };
}
/**
 * Scores a review against the known issues of a dataset case. A finding is
 * offered to the judge only when it shares the issue's path and its lines come
 * within `lineWindow` of the issue's range, or it is file-level (line 0).
 * Each finding and each issue match at most once. Informational findings carry
 * no claim of a defect, so they are neither matched nor counted as false
 * positives. Recall is omitted for a case with no issues, and precision is
 * omitted for a review with no actionable findings or a non-exhaustive case.
 */
export declare class ReviewEvalScorer {
    private readonly judge;
    private readonly lineWindow;
    constructor(props: ReviewEvalScorerProps);
    score(evalCase: EvalCaseInput, review: Review, run: RunMeta): Promise<CaseScore>;
    aggregate(runs: CaseScore[]): AggregateReport;
    private summarize;
    private caseCostSummary;
    private costSummary;
    private recallSummary;
    private unionRecall;
    private precisionSummary;
    private summary;
    private ratio;
    private actionableIndexes;
    private matchIssue;
    private candidatesFor;
    private distance;
}
export {};
