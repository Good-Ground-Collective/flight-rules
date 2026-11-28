import type { EvalIssue } from "./eval-case.schema.js";
import type { NewFinding } from "../review.schema.js";
export interface JudgeVerdict {
    same: boolean;
    reason: string;
}
/**
 * Decides whether a review finding describes a known issue. Consumers supply
 * the implementation, model and credentials; the package ships none.
 */
export interface Judge {
    judge(issue: EvalIssue, finding: NewFinding): Promise<JudgeVerdict>;
}
