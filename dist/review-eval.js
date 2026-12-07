// src/code-review/eval/eval-case.schema.ts
import { z as z2 } from "zod";

// src/code-review/review.schema.ts
import { z } from "zod";
var reviewContractVersion = 1;
var reviewSchemaRevision = 1;
var ReviewOutcomeSchema = z.enum(["APPROVED", "CHANGES_NEEDED", "ESCALATE", "INCOMPLETE"]);
var FindingIdSchema = z.string().regex(/^f-[a-f0-9]{10}$/);
var HeadShaSchema = z.string().regex(/^[a-f0-9]{40}$/);
var ReviewPathSchema = z.string().max(400).regex(/^(?!\/)(?!.*\\)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\p{Cc}]*$/u);
var TextSchema = z.string().min(1).max(16e3);
var LineTextSchema = z.string().min(1).max(400).regex(/^[^\r\n]+$/);
var PositiveIdSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
var HttpsUrlSchema = z.url().regex(/^https:\/\//);
var CategorySchema = z.enum([
  "security",
  "correctness",
  "data",
  "deployment",
  "design",
  "testing",
  "performance",
  "readability",
  "docs"
]);
var ActionLabelSchema = z.enum([
  "issue",
  "todo",
  "suggestion",
  "question",
  "chore",
  "nitpick",
  "typo",
  "polish"
]);
var InformationLabelSchema = z.enum(["praise", "note", "thought"]);
var SeveritySchema = z.enum(["critical", "major", "minor", "trivial"]);
var DecisionOptionsSchema = z.array(
  z.strictObject({ id: z.string().regex(/^[a-z][a-z0-9-]{0,79}$/), description: TextSchema })
).min(2);
var findingFields = {
  path: ReviewPathSchema,
  line: z.number().int().nonnegative(),
  start_line: z.number().int().positive().optional(),
  category: CategorySchema.optional(),
  subject: LineTextSchema,
  discussion: TextSchema,
  related_finding_id: FindingIdSchema.optional()
};
var actionFields = {
  ...findingFields,
  label: ActionLabelSchema,
  type: z.enum(["fix", "clarify"]),
  blocking: z.boolean(),
  severity: SeveritySchema,
  details: TextSchema,
  resolved_when: TextSchema
};
var decisionFields = {
  ...actionFields,
  type: z.literal("decide"),
  decision_owner: LineTextSchema,
  decision_options: DecisionOptionsSchema
};
var informationFields = {
  ...findingFields,
  label: InformationLabelSchema,
  blocking: z.literal(false),
  details: TextSchema.optional()
};
var NewFindingSchema = z.union([
  z.strictObject(actionFields),
  z.strictObject(decisionFields),
  z.strictObject(informationFields)
]);
var ActionableFindingSchema = z.union([
  z.strictObject({ ...actionFields, id: FindingIdSchema }),
  z.strictObject({ ...decisionFields, id: FindingIdSchema })
]);
var StoredFindingSchema = z.union([
  ...ActionableFindingSchema.options,
  z.strictObject({ ...informationFields, id: FindingIdSchema })
]);
var ReviewEvidenceSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("github_comment"),
    comment_id: PositiveIdSchema,
    url: HttpsUrlSchema
  }),
  z.strictObject({
    kind: z.literal("code"),
    commit_sha: HeadShaSchema,
    path: ReviewPathSchema.min(1),
    line: z.number().int().positive()
  }),
  z.strictObject({ kind: z.literal("commit"), sha: HeadShaSchema }),
  z.strictObject({
    kind: z.literal("check_run"),
    check_run_id: PositiveIdSchema,
    commit_sha: HeadShaSchema
  }),
  z.strictObject({ kind: z.literal("document"), url: HttpsUrlSchema }),
  z.strictObject({
    kind: z.literal("verification"),
    commit_sha: HeadShaSchema,
    command: TextSchema,
    result: z.literal("passed"),
    report_url: HttpsUrlSchema
  }),
  z.strictObject({
    kind: z.literal("thread_resolution"),
    thread_id: z.string().min(1),
    author_id: PositiveIdSchema
  })
]);
var DecisionAnswerSchema = z.strictObject({
  comment_id: PositiveIdSchema,
  author_id: PositiveIdSchema,
  option_id: z.string().min(1)
});
var transitionFields = {
  id: FindingIdSchema,
  reason: TextSchema,
  reply: TextSchema.optional(),
  decision: DecisionAnswerSchema.optional()
};
var PriorFindingSchema = z.union([
  z.strictObject({
    ...transitionFields,
    status: z.literal("resolved"),
    evidence: z.array(ReviewEvidenceSchema).min(1)
  }),
  z.strictObject({
    ...transitionFields,
    status: z.literal("withdrawn"),
    evidence: z.array(ReviewEvidenceSchema).min(1),
    withdrawal_basis: z.enum(["incorrect", "no_longer_applicable", "dismissed"])
  }),
  z.strictObject({
    ...transitionFields,
    status: z.literal("still_open"),
    evidence: z.array(ReviewEvidenceSchema).optional(),
    updated_finding: ActionableFindingSchema.optional()
  })
]);
var reviewFields = {
  contract_version: z.literal(reviewContractVersion),
  schema_revision: z.literal(reviewSchemaRevision),
  head_sha: HeadShaSchema,
  review_complete: z.boolean(),
  incomplete_reason: z.string().max(16e3).optional(),
  summary: TextSchema,
  outcome: ReviewOutcomeSchema,
  outcome_reason: TextSchema,
  remaining_risk: TextSchema,
  extensions: z.record(z.string(), z.json()).optional()
};
var ReviewSchema = z.strictObject({
  ...reviewFields,
  findings: z.array(NewFindingSchema),
  prior_findings: z.array(PriorFindingSchema)
});
var FindingRecordSchema = z.strictObject({
  v: z.literal(reviewContractVersion),
  schema_revision: z.literal(reviewSchemaRevision),
  finding: ActionableFindingSchema,
  status: z.enum(["open", "resolved", "withdrawn"]),
  evidence: z.array(ReviewEvidenceSchema),
  decision: DecisionAnswerSchema.optional()
});
var ReviewStateSchema = z.strictObject({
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
          z.strictObject({ kind: z.literal("review_comment"), comment_id: PositiveIdSchema }),
          z.strictObject({ kind: z.literal("review_body"), review_id: PositiveIdSchema })
        ])
      }),
      z.strictObject({
        id: FindingIdSchema,
        status: z.literal("informational"),
        fingerprint: z.string().min(1),
        finding: z.strictObject({ ...informationFields, id: FindingIdSchema }).optional()
      })
    ])
  )
});
var TransportReviewSchema = z.strictObject({
  ...reviewFields,
  findings: z.array(
    z.strictObject({
      ...actionFields,
      type: z.enum(["fix", "clarify", "decide"]).optional(),
      label: z.enum([...ActionLabelSchema.options, ...InformationLabelSchema.options]),
      severity: SeveritySchema.optional(),
      details: TextSchema.optional(),
      resolved_when: TextSchema.optional(),
      decision_owner: LineTextSchema.optional(),
      decision_options: DecisionOptionsSchema.optional()
    })
  ),
  prior_findings: z.array(
    z.strictObject({
      ...transitionFields,
      status: z.enum(["resolved", "still_open", "withdrawn"]),
      evidence: z.array(ReviewEvidenceSchema).optional(),
      withdrawal_basis: z.enum(["incorrect", "no_longer_applicable", "dismissed"]).optional(),
      updated_finding: StoredFindingSchema.optional()
    })
  )
});

// src/code-review/eval/eval-case.schema.ts
var anchorRangeValidator = (anchor) => anchor.start_line === void 0 || anchor.line > 0 && anchor.start_line <= anchor.line;
var anchorRangeMessage = {
  message: "start_line must not exceed a positive line anchor; a file-level issue (line 0) has no start_line",
  path: ["start_line"]
};
var EvalAnchorSchema = z2.strictObject({
  path: ReviewPathSchema,
  start_line: z2.number().int().positive().optional(),
  line: z2.number().int().nonnegative().describe("Zero marks a file-level anchor.")
}).refine(anchorRangeValidator, anchorRangeMessage);
var EvalIssueSchema = z2.strictObject({
  id: z2.string().min(1).describe("Stable within the case; reported in matches and misses."),
  path: ReviewPathSchema,
  start_line: z2.number().int().positive().optional(),
  line: z2.number().int().nonnegative().describe("Zero marks a file-level issue."),
  category: CategorySchema.optional(),
  severity: SeveritySchema.optional(),
  description: z2.string().min(1).describe("What is wrong, in the words a judge compares against."),
  also_at: z2.array(EvalAnchorSchema).optional().describe(
    "Other places a finding for this defect may legitimately anchor, such as the test file as well as the untested code for a missing test."
  )
}).refine(anchorRangeValidator, anchorRangeMessage);
var EvalCaseSchema = z2.strictObject({
  id: z2.string().min(1),
  repo: z2.string().min(1),
  base_sha: z2.string().regex(/^[a-f0-9]{40}$/),
  head_sha: z2.string().regex(/^[a-f0-9]{40}$/),
  dataset: z2.string().min(1),
  exhaustive: z2.boolean().default(false).describe(
    "True only when the issues list is the complete ground truth; enables precision."
  ),
  issues: z2.array(EvalIssueSchema)
});

// src/code-review/eval/review-eval-scorer.ts
import { z as z3 } from "zod";
var ReviewEvalScorerPropsSchema = z3.strictObject({
  judge: z3.custom(
    (value) => typeof value === "object" && value !== null && "judge" in value
  ),
  lineWindow: z3.number().int().nonnegative().default(5)
});
var RunMetaSchema = z3.strictObject({
  cost_usd: z3.number().nonnegative(),
  duration_ms: z3.number().nonnegative()
});
var ScoreListSchema = z3.array(z3.number()).min(1);
var ReviewEvalScorer = class {
  judge;
  lineWindow;
  constructor(props) {
    const parsed = ReviewEvalScorerPropsSchema.parse(props);
    this.judge = parsed.judge;
    this.lineWindow = parsed.lineWindow;
  }
  async score(evalCase, review, run) {
    const parsedCase = EvalCaseSchema.parse(evalCase);
    const parsedReview = ReviewSchema.parse(review);
    const meta = RunMetaSchema.parse(run);
    const claimed = /* @__PURE__ */ new Set();
    const matches = [];
    const missed = [];
    for (const issue of parsedCase.issues) {
      const match = await this.matchIssue(
        issue,
        parsedReview.findings,
        claimed
      );
      if (match === void 0) {
        missed.push(issue.id);
      } else {
        claimed.add(match.finding_index);
        matches.push(match);
      }
    }
    const actionable = this.actionableIndexes(parsedReview.findings);
    const unmatched = actionable.filter((index) => !claimed.has(index));
    const score = {
      dataset: parsedCase.dataset,
      case_id: parsedCase.id,
      exhaustive: parsedCase.exhaustive,
      issue_count: parsedCase.issues.length,
      matches,
      missed_issue_ids: missed,
      unmatched_finding_indexes: unmatched,
      cost_usd: meta.cost_usd,
      duration_ms: meta.duration_ms
    };
    const recall = this.ratio(matches.length, parsedCase.issues.length);
    if (recall !== void 0) {
      score.recall = recall;
    }
    const precision = this.ratio(matches.length, actionable.length);
    if (parsedCase.exhaustive && precision !== void 0) {
      score.precision = precision;
    }
    return score;
  }
  aggregate(runs) {
    const byCase = /* @__PURE__ */ new Map();
    for (const run of runs) {
      const key = JSON.stringify([run.dataset, run.case_id]);
      byCase.set(key, [...byCase.get(key) ?? [], run]);
    }
    const summaries = [...byCase.values()].map(
      (caseRuns) => this.summarize(caseRuns)
    );
    const matchedAcrossCases = summaries.reduce(
      (sum, entry) => sum + entry.unionMatched,
      0
    );
    const issuesAcrossCases = summaries.reduce(
      (sum, entry) => sum + entry.issueCount,
      0
    );
    return {
      cases: summaries.map((entry) => entry.aggregate),
      overall: {
        runs: runs.length,
        ...this.recallSummary(runs),
        ...this.unionRecall(matchedAcrossCases, issuesAcrossCases),
        ...this.precisionSummary(runs),
        ...this.costSummary(runs)
      }
    };
  }
  summarize(runs) {
    const [first] = runs;
    const matchedIssues = new Set(
      runs.flatMap((run) => run.matches.map((match) => match.issue_id))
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
        ...this.caseCostSummary(runs)
      }
    };
  }
  caseCostSummary(runs) {
    return {
      cost_usd: this.summary(runs.map((run) => run.cost_usd)),
      duration_ms: this.summary(runs.map((run) => run.duration_ms))
    };
  }
  costSummary(runs) {
    if (runs.length === 0) {
      return {};
    }
    return this.caseCostSummary(runs);
  }
  recallSummary(runs) {
    const values = runs.flatMap(
      (run) => run.recall === void 0 ? [] : [run.recall]
    );
    return values.length === 0 ? {} : { recall: this.summary(values) };
  }
  unionRecall(matched, issues) {
    const recall = this.ratio(matched, issues);
    return recall === void 0 ? {} : { union_recall: recall };
  }
  precisionSummary(runs) {
    const values = runs.flatMap(
      (run) => run.precision === void 0 ? [] : [run.precision]
    );
    return values.length === 0 ? {} : { precision: this.summary(values) };
  }
  summary(values) {
    const parsed = ScoreListSchema.parse(values);
    const mean = parsed.reduce((sum, value) => sum + value, 0) / parsed.length;
    if (parsed.length < 2) {
      return { mean, stddev: 0 };
    }
    const squares = parsed.reduce((sum, value) => sum + (value - mean) ** 2, 0);
    return { mean, stddev: Math.sqrt(squares / (parsed.length - 1)) };
  }
  ratio(numerator, denominator) {
    return denominator === 0 ? void 0 : numerator / denominator;
  }
  actionableIndexes(findings) {
    return findings.flatMap(
      (finding, index) => "severity" in finding ? [index] : []
    );
  }
  async matchIssue(issue, findings, claimed) {
    const candidates = this.candidatesFor(issue, findings, claimed);
    for (const candidate of candidates) {
      const verdict = await this.judge.judge(issue, candidate.finding);
      if (verdict.same) {
        return {
          issue_id: issue.id,
          finding_index: candidate.index,
          reason: verdict.reason
        };
      }
    }
    return void 0;
  }
  candidatesFor(issue, findings, claimed) {
    const actionable = new Set(this.actionableIndexes(findings));
    const candidates = [];
    const anchors = [issue, ...issue.also_at ?? []];
    findings.forEach((finding, index) => {
      const onPath = anchors.filter((anchor) => anchor.path === finding.path);
      if (!actionable.has(index) || claimed.has(index) || onPath.length === 0) {
        return;
      }
      const distance = Math.min(
        ...onPath.map((anchor) => this.distance(anchor, finding))
      );
      if (distance <= this.lineWindow || finding.line === 0) {
        candidates.push({ index, finding, distance });
      }
    });
    return candidates.sort(
      (a, b) => a.distance - b.distance || a.index - b.index
    );
  }
  distance(anchor, finding) {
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
};
export {
  EvalAnchorSchema,
  EvalCaseSchema,
  EvalIssueSchema,
  ReviewEvalScorer
};
