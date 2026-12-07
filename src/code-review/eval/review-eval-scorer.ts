import { z } from "zod";
import { EvalCaseSchema } from "./eval-case.schema.js";
import type {
  EvalAnchor,
  EvalCaseInput,
  EvalIssue,
} from "./eval-case.schema.js";
import type { Judge } from "./judge.js";
import { ReviewSchema } from "../review.schema.js";
import type { NewFinding, Review } from "../review.schema.js";

const ReviewEvalScorerPropsSchema = z.strictObject({
  judge: z.custom<Judge>(
    (value) => typeof value === "object" && value !== null && "judge" in value,
  ),
  lineWindow: z.number().int().nonnegative().default(5),
});
const RunMetaSchema = z.strictObject({
  cost_usd: z.number().nonnegative(),
  duration_ms: z.number().nonnegative(),
});
const ScoreListSchema = z.array(z.number()).min(1);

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

interface CaseSummary {
  unionMatched: number;
  issueCount: number;
  aggregate: CaseAggregate;
}
interface Candidate {
  index: number;
  finding: NewFinding;
  distance: number;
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
export class ReviewEvalScorer {
  private readonly judge: Judge;
  private readonly lineWindow: number;

  constructor(props: ReviewEvalScorerProps) {
    const parsed = ReviewEvalScorerPropsSchema.parse(props);
    this.judge = parsed.judge;
    this.lineWindow = parsed.lineWindow;
  }

  async score(
    evalCase: EvalCaseInput,
    review: Review,
    run: RunMeta,
  ): Promise<CaseScore> {
    const parsedCase = EvalCaseSchema.parse(evalCase);
    const parsedReview = ReviewSchema.parse(review);
    const meta = RunMetaSchema.parse(run);
    const claimed = new Set<number>();
    const matches: IssueMatch[] = [];
    const missed: string[] = [];

    for (const issue of parsedCase.issues) {
      const match = await this.matchIssue(
        issue,
        parsedReview.findings,
        claimed,
      );

      if (match === undefined) {
        missed.push(issue.id);
      } else {
        claimed.add(match.finding_index);
        matches.push(match);
      }
    }

    const actionable = this.actionableIndexes(parsedReview.findings);
    const unmatched = actionable.filter((index) => !claimed.has(index));
    const score: CaseScore = {
      dataset: parsedCase.dataset,
      case_id: parsedCase.id,
      exhaustive: parsedCase.exhaustive,
      issue_count: parsedCase.issues.length,
      matches,
      missed_issue_ids: missed,
      unmatched_finding_indexes: unmatched,
      cost_usd: meta.cost_usd,
      duration_ms: meta.duration_ms,
    };
    const recall = this.ratio(matches.length, parsedCase.issues.length);

    if (recall !== undefined) {
      score.recall = recall;
    }

    const precision = this.ratio(matches.length, actionable.length);

    if (parsedCase.exhaustive && precision !== undefined) {
      score.precision = precision;
    }

    return score;
  }

  aggregate(runs: CaseScore[]): AggregateReport {
    const byCase = new Map<string, CaseScore[]>();

    for (const run of runs) {
      const key = JSON.stringify([run.dataset, run.case_id]);

      byCase.set(key, [...(byCase.get(key) ?? []), run]);
    }

    const summaries = [...byCase.values()].map((caseRuns) =>
      this.summarize(caseRuns),
    );
    const matchedAcrossCases = summaries.reduce(
      (sum, entry) => sum + entry.unionMatched,
      0,
    );
    const issuesAcrossCases = summaries.reduce(
      (sum, entry) => sum + entry.issueCount,
      0,
    );

    return {
      cases: summaries.map((entry) => entry.aggregate),
      overall: {
        runs: runs.length,
        ...this.recallSummary(runs),
        ...this.unionRecall(matchedAcrossCases, issuesAcrossCases),
        ...this.precisionSummary(runs),
        ...this.costSummary(runs),
      },
    };
  }

  private summarize(runs: CaseScore[]): CaseSummary {
    const [first] = runs;
    const matchedIssues = new Set(
      runs.flatMap((run) => run.matches.map((match) => match.issue_id)),
    );
    const issueCount = Math.max(...runs.map((run) => run.issue_count));

    return {
      unionMatched: matchedIssues.size,
      issueCount,
      aggregate: {
        dataset: first?.dataset ?? "",
        case_id: first?.case_id ?? "",
        runs: runs.length,
        ...this.recallSummary(runs),
        ...this.unionRecall(matchedIssues.size, issueCount),
        ...this.precisionSummary(runs),
        ...this.caseCostSummary(runs),
      },
    };
  }

  private caseCostSummary(runs: CaseScore[]): {
    cost_usd: MetricSummary;
    duration_ms: MetricSummary;
  } {
    return {
      cost_usd: this.summary(runs.map((run) => run.cost_usd)),
      duration_ms: this.summary(runs.map((run) => run.duration_ms)),
    };
  }

  private costSummary(runs: CaseScore[]): {
    cost_usd?: MetricSummary;
    duration_ms?: MetricSummary;
  } {
    if (runs.length === 0) {
      return {};
    }

    return this.caseCostSummary(runs);
  }

  private recallSummary(runs: CaseScore[]): { recall?: MetricSummary } {
    const values = runs.flatMap((run) =>
      run.recall === undefined ? [] : [run.recall],
    );

    return values.length === 0 ? {} : { recall: this.summary(values) };
  }

  private unionRecall(
    matched: number,
    issues: number,
  ): { union_recall?: number } {
    const recall = this.ratio(matched, issues);

    return recall === undefined ? {} : { union_recall: recall };
  }

  private precisionSummary(runs: CaseScore[]): { precision?: MetricSummary } {
    const values = runs.flatMap((run) =>
      run.precision === undefined ? [] : [run.precision],
    );

    return values.length === 0 ? {} : { precision: this.summary(values) };
  }

  private summary(values: number[]): MetricSummary {
    const parsed = ScoreListSchema.parse(values);
    const mean = parsed.reduce((sum, value) => sum + value, 0) / parsed.length;

    if (parsed.length < 2) {
      return { mean, stddev: 0 };
    }

    const squares = parsed.reduce((sum, value) => sum + (value - mean) ** 2, 0);

    return { mean, stddev: Math.sqrt(squares / (parsed.length - 1)) };
  }

  private ratio(numerator: number, denominator: number): number | undefined {
    return denominator === 0 ? undefined : numerator / denominator;
  }

  private actionableIndexes(findings: NewFinding[]): number[] {
    return findings.flatMap((finding, index) =>
      "severity" in finding ? [index] : [],
    );
  }

  private async matchIssue(
    issue: EvalIssue,
    findings: NewFinding[],
    claimed: Set<number>,
  ): Promise<IssueMatch | undefined> {
    const candidates = this.candidatesFor(issue, findings, claimed);

    for (const candidate of candidates) {
      const verdict = await this.judge.judge(issue, candidate.finding);

      if (verdict.same) {
        return {
          issue_id: issue.id,
          finding_index: candidate.index,
          reason: verdict.reason,
        };
      }
    }

    return undefined;
  }

  private candidatesFor(
    issue: EvalIssue,
    findings: NewFinding[],
    claimed: Set<number>,
  ): Candidate[] {
    const actionable = new Set(this.actionableIndexes(findings));
    const candidates: Candidate[] = [];

    const anchors: EvalAnchor[] = [issue, ...(issue.also_at ?? [])];

    findings.forEach((finding, index) => {
      const onPath = anchors.filter((anchor) => anchor.path === finding.path);

      if (!actionable.has(index) || claimed.has(index) || onPath.length === 0) {
        return;
      }

      const distance = Math.min(
        ...onPath.map((anchor) => this.distance(anchor, finding)),
      );

      if (distance <= this.lineWindow || finding.line === 0) {
        candidates.push({ index, finding, distance });
      }
    });

    return candidates.sort(
      (a, b) => a.distance - b.distance || a.index - b.index,
    );
  }

  private distance(anchor: EvalAnchor, finding: NewFinding): number {
    if (anchor.line === 0) {
      return 0;
    }

    if (finding.line === 0) {
      return Number.MAX_SAFE_INTEGER;
    }

    const anchorStart = anchor.start_line ?? anchor.line;
    const findingStart = finding.start_line ?? finding.line;

    return Math.max(0, findingStart - anchor.line, anchorStart - finding.line);
  }
}
