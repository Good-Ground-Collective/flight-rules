import { describe, expect, it } from "vitest";
import { EvalCaseSchema } from "../eval-case.schema.js";
import type { EvalCase, EvalIssue } from "../eval-case.schema.js";
import type { Judge, JudgeVerdict } from "../judge.js";
import { ReviewEvalScorer } from "../review-eval-scorer.js";
import { ReviewSchema } from "../../review.schema.js";
import type { NewFinding, Review } from "../../review.schema.js";

const head = "a".repeat(40);
const meta = { cost_usd: 0.5, duration_ms: 1000 };

class SubjectJudge implements Judge {
  readonly calls: string[] = [];

  async judge(issue: EvalIssue, finding: NewFinding): Promise<JudgeVerdict> {
    this.calls.push(`${issue.id}:${finding.line}`);

    return {
      same: finding.subject === issue.id,
      reason: "subject equals issue id",
    };
  }
}

const makeCase = (overrides: Partial<EvalCase> = {}): EvalCase =>
  EvalCaseSchema.parse({
    id: "case-1",
    repo: "org/repo",
    base_sha: "b".repeat(40),
    head_sha: head,
    dataset: "unit",
    issues: [
      {
        id: "i1",
        path: "src/a.ts",
        line: 10,
        description: "Missing tenant filter.",
      },
      { id: "i2", path: "src/a.ts", line: 40, description: "Unchecked null." },
    ],
    ...overrides,
  });
const action = (
  subject: string,
  line: number,
  path = "src/a.ts",
): NewFinding => ({
  path,
  line,
  label: "issue",
  type: "fix",
  blocking: true,
  severity: "major",
  subject,
  discussion: "Discussion.",
  details: "Details.",
  resolved_when: "Fixed.",
});
const note = (subject: string, line: number): NewFinding => ({
  path: "src/a.ts",
  line,
  label: "note",
  blocking: false,
  subject,
  discussion: "Discussion.",
});
const makeReview = (findings: NewFinding[]): Review =>
  ReviewSchema.parse({
    contract_version: 1,
    schema_revision: 1,
    head_sha: head,
    review_complete: true,
    summary: "Summary.",
    outcome: "APPROVED",
    outcome_reason: "Reason.",
    remaining_risk: "None.",
    findings,
    prior_findings: [],
  });

describe("ReviewEvalScorer", () => {
  it("scores an oracle review at recall 1 and an empty review at recall 0", async () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });
    const evalCase = makeCase();
    const oracle = makeReview([action("i1", 10), action("i2", 40)]);

    const full = await scorer.score(evalCase, oracle, meta);
    const empty = await scorer.score(evalCase, makeReview([]), meta);

    expect(full.recall).toBe(1);
    expect(full.matches.map((match) => match.issue_id)).toEqual(["i1", "i2"]);
    expect(full.cost_usd).toBe(0.5);
    expect(full.duration_ms).toBe(1000);
    expect(empty.recall).toBe(0);
    expect(empty.missed_issue_ids).toEqual(["i1", "i2"]);
  });

  it("never offers out-of-window findings to the judge", async () => {
    const judge = new SubjectJudge();
    const scorer = new ReviewEvalScorer({ judge, lineWindow: 5 });

    const score = await scorer.score(
      makeCase(),
      makeReview([action("i1", 16)]),
      meta,
    );

    expect(judge.calls).toEqual([]);
    expect(score.missed_issue_ids).toEqual(["i1", "i2"]);
    expect(score.unmatched_finding_indexes).toEqual([0]);
  });

  it("honours the window, other paths and file-level findings, nearest first", async () => {
    const judge = new SubjectJudge();
    const scorer = new ReviewEvalScorer({ judge });
    const review = makeReview([
      action("x", 15),
      action("x", 0),
      action("x", 12),
      action("x", 10, "src/b.ts"),
    ]);

    await scorer.score(
      makeCase({ issues: [makeCase().issues[0] as EvalIssue] }),
      review,
      meta,
    );

    expect(judge.calls).toEqual(["i1:12", "i1:15", "i1:0"]);
  });

  it("matches one-to-one so a finding cannot satisfy two issues", async () => {
    const lenient: Judge = {
      judge: async () => ({ same: true, reason: "always" }),
    };
    const scorer = new ReviewEvalScorer({ judge: lenient });
    const evalCase = makeCase({
      issues: [
        { id: "i1", path: "src/a.ts", line: 10, description: "One." },
        { id: "i2", path: "src/a.ts", line: 12, description: "Two." },
      ],
    });

    const score = await scorer.score(
      evalCase,
      makeReview([action("x", 11)]),
      meta,
    );

    expect(score.matches).toHaveLength(1);
    expect(score.missed_issue_ids).toEqual(["i2"]);
    expect(score.recall).toBe(0.5);
  });

  it("reports precision only for exhaustive cases", async () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });
    const review = makeReview([action("i1", 10), action("noise", 90)]);

    const open = await scorer.score(makeCase(), review, meta);
    const exhaustive = await scorer.score(
      makeCase({ exhaustive: true }),
      review,
      meta,
    );

    expect(open.precision).toBeUndefined();
    expect(exhaustive.precision).toBe(0.5);
    expect(exhaustive.unmatched_finding_indexes).toEqual([1]);
  });

  it("does not count informational findings as false positives", async () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });
    const review = makeReview([action("i1", 10), note("praise", 11)]);

    const score = await scorer.score(
      makeCase({ exhaustive: true }),
      review,
      meta,
    );

    expect(score.precision).toBe(1);
    expect(score.unmatched_finding_indexes).toEqual([]);
  });

  it("aggregates mean, sample standard deviation and union recall across repeats", async () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });
    const evalCase = makeCase({ exhaustive: true });
    const runs = [
      await scorer.score(evalCase, makeReview([action("i1", 10)]), {
        cost_usd: 1,
        duration_ms: 100,
      }),
      await scorer.score(evalCase, makeReview([action("i2", 40)]), {
        cost_usd: 3,
        duration_ms: 300,
      }),
    ];

    const report = scorer.aggregate(runs);
    const only = report.cases[0];

    expect(only?.runs).toBe(2);
    expect(only?.recall?.mean).toBe(0.5);
    expect(only?.recall?.stddev).toBe(0);
    expect(only?.union_recall).toBe(1);
    expect(only?.cost_usd.mean).toBe(2);
    expect(only?.cost_usd.stddev).toBeCloseTo(Math.SQRT2, 10);
    expect(report.overall.union_recall).toBe(1);
    expect(report.overall.duration_ms?.mean).toBe(200);
    expect(report.overall.precision?.mean).toBe(1);
  });

  it("omits recall for a case with no issues and precision for a review with no actionable findings", async () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });
    const noIssues = makeCase({ issues: [], exhaustive: true });

    const quiet = await scorer.score(
      noIssues,
      makeReview([note("praise", 1)]),
      meta,
    );
    const noisy = await scorer.score(
      noIssues,
      makeReview([action("x", 1)]),
      meta,
    );
    const silent = await scorer.score(
      makeCase({ exhaustive: true }),
      makeReview([]),
      meta,
    );

    expect(quiet.recall).toBeUndefined();
    expect(quiet.precision).toBeUndefined();
    expect(noisy.precision).toBe(0);
    expect(silent.recall).toBe(0);
    expect(silent.precision).toBeUndefined();
  });

  it("excludes undefined metrics from aggregates and leaves them undefined when every run lacks them", async () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });
    const noIssues = makeCase({ id: "empty", issues: [], exhaustive: true });
    const withIssues = makeCase({ exhaustive: true });
    const emptyRun = await scorer.score(noIssues, makeReview([]), meta);
    const hit = await scorer.score(
      withIssues,
      makeReview([action("i1", 10)]),
      meta,
    );
    const miss = await scorer.score(withIssues, makeReview([]), meta);

    const onlyEmpty = scorer.aggregate([emptyRun]);
    const mixed = scorer.aggregate([emptyRun, hit, miss]);

    expect(onlyEmpty.cases[0]?.recall).toBeUndefined();
    expect(onlyEmpty.cases[0]?.union_recall).toBeUndefined();
    expect(onlyEmpty.overall.recall).toBeUndefined();
    expect(onlyEmpty.overall.union_recall).toBeUndefined();
    expect(onlyEmpty.overall.precision).toBeUndefined();
    expect(onlyEmpty.overall.cost_usd?.mean).toBe(0.5);
    expect(mixed.overall.recall?.mean).toBe(0.25);
    expect(mixed.overall.precision?.mean).toBe(1);
    expect(mixed.overall.union_recall).toBe(0.5);
    expect(
      mixed.cases.find((entry) => entry.case_id === "empty")?.recall,
    ).toBeUndefined();
  });

  it("reports zero standard deviation for a single run", async () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });
    const run = await scorer.score(makeCase(), makeReview([]), meta);

    const report = scorer.aggregate([run]);

    expect(report.overall.cost_usd).toEqual({ mean: 0.5, stddev: 0 });
    expect(report.overall.precision).toBeUndefined();
  });

  it("omits every metric when aggregating no runs", () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });

    const report = scorer.aggregate([]);

    expect(report.cases).toEqual([]);
    expect(report.overall).toEqual({ runs: 0 });
  });

  it("keeps equal case ids from different datasets separate", async () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });
    const first = makeCase({ dataset: "alpha" });
    const second = makeCase({ dataset: "beta" });
    const runs = [
      await scorer.score(first, makeReview([action("i1", 10)]), meta),
      await scorer.score(second, makeReview([action("i2", 40)]), meta),
    ];

    const report = scorer.aggregate(runs);

    expect(report.cases.map((entry) => entry.dataset)).toEqual([
      "alpha",
      "beta",
    ]);
    expect(report.cases.map((entry) => entry.union_recall)).toEqual([0.5, 0.5]);
    expect(report.overall.union_recall).toBe(0.5);
  });

  it("matches a multi-line issue by an overlapping range and excludes one just outside the window", async () => {
    const judge = new SubjectJudge();
    const scorer = new ReviewEvalScorer({ judge, lineWindow: 5 });
    const evalCase = makeCase({
      issues: [
        {
          id: "span",
          path: "src/a.ts",
          start_line: 20,
          line: 30,
          description: "Spans lines.",
        },
      ],
    });
    const overlapping: NewFinding = {
      ...action("span", 28),
      start_line: 25,
    };
    const justOutside: NewFinding = { ...action("span", 41), start_line: 36 };
    const justInside: NewFinding = { ...action("span", 40), start_line: 35 };

    await scorer.score(evalCase, makeReview([justOutside]), meta);
    const outside = judge.calls.length;
    const hit = await scorer.score(evalCase, makeReview([overlapping]), meta);
    await scorer.score(evalCase, makeReview([justInside]), meta);

    expect(outside).toBe(0);
    expect(hit.matches.map((match) => match.issue_id)).toEqual(["span"]);
    expect(judge.calls).toEqual(["span:28", "span:40"]);
  });

  it("offers every same-path finding for a file-level issue", async () => {
    const judge = new SubjectJudge();
    const scorer = new ReviewEvalScorer({ judge });
    const evalCase = makeCase({
      issues: [
        {
          id: "file",
          path: "src/a.ts",
          line: 0,
          description: "Whole file.",
        },
      ],
    });

    const score = await scorer.score(
      evalCase,
      makeReview([action("x", 200), action("file", 90)]),
      meta,
    );

    expect(judge.calls).toEqual(["file:200", "file:90"]);
    expect(score.matches.map((match) => match.finding_index)).toEqual([1]);
  });

  it("offers findings near an also_at anchor, nearest anchor first", async () => {
    const judge = new SubjectJudge();
    const scorer = new ReviewEvalScorer({ judge, lineWindow: 3 });
    const evalCase = makeCase({
      issues: [
        {
          id: "untested",
          path: "src/a.ts",
          line: 10,
          description: "The new branch has no test.",
          also_at: [{ path: "src/a.test.ts", line: 40 }],
        },
      ],
    });

    const score = await scorer.score(
      evalCase,
      makeReview([
        action("untested", 12),
        action("x", 41, "src/a.test.ts"),
        action("x", 90, "src/a.test.ts"),
        action("x", 40, "src/b.ts"),
      ]),
      meta,
    );

    expect(judge.calls).toEqual(["untested:41", "untested:12"]);
    expect(score.matches.map((match) => match.finding_index)).toEqual([0]);
    expect(score.recall).toBe(1);
  });

  it("offers a finding once when it is near two anchors on one path", async () => {
    const judge = new SubjectJudge();
    const scorer = new ReviewEvalScorer({ judge, lineWindow: 3 });
    const evalCase = makeCase({
      issues: [
        {
          id: "i1",
          path: "src/a.ts",
          line: 10,
          description: "Two places.",
          also_at: [{ path: "src/a.ts", line: 12 }],
        },
      ],
    });

    await scorer.score(evalCase, makeReview([action("x", 11)]), meta);

    expect(judge.calls).toEqual(["i1:11"]);
  });

  it("rejects an empty list instead of returning a NaN mean", () => {
    const scorer = new ReviewEvalScorer({ judge: new SubjectJudge() });
    const summary: unknown = Reflect.get(scorer, "summary");

    expect(typeof summary).toBe("function");

    if (typeof summary !== "function") {
      return;
    }

    expect(() => Reflect.apply(summary, scorer, [[]])).toThrow();
    expect(Reflect.apply(summary, scorer, [[2]])).toEqual({
      mean: 2,
      stddev: 0,
    });
  });
});
