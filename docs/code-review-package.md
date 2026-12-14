# Shared autonomous review package

The local autonomous-code-review skill and GitHub Actions use one review
method and findings contract. The reviewer reads code and returns a result;
the poster validates that result, checks evidence and human authority, persists
finding state, and applies its own approval policy. A later pass carries the
same finding IDs and conversation forward.

## Consumer entry points

Install an exact version of `@good-ground-collective/flight-rules` from GitHub
Packages. The registry is `https://npm.pkg.github.com`; authentication needs a
token that can read the package, including when a consumer is in another org.
Configure the scope registry and token in the consuming workflow, outside
PR-controlled files. Release CI publishes with its repository GITHUB_TOKEN;
the release job requests packages: write. This PR does not publish a package
or grant cross-repo access until merged/released through that workflow.

The package exports `./review`, `./review/eval`, `./review/schema` and `./review/transport-schema`.
It also ships the canonical contract, charters and method in docs/.

`load({ paths })` selects the core coding charter plus every language charter
whose `applies-to` globs match one of `paths` — pass the PR's changed files.
Without `paths` it returns the core and every language charter, each scoped by
its own globs. If no language charter matches the selected paths, only the core is returned.

```js
import {
  reviewContract,
  FileReviewPolicy,
  EvidenceReviewPlanner,
  GitHubReviewVerifier,
  JsonReviewCodec,
} from "@good-ground-collective/flight-rules/review";

const policy = new FileReviewPolicy().load({ paths: changedFiles });
const schemas = reviewContract.schemas();
// Feed policy.method, policy.charter (or policy.charters, one per document),
// trusted repo rules and schemas.transport into one reviewer run. The consumer
// owns its rubric and model choice.
const result = reviewContract.parse(modelOutput);
const planner = new EvidenceReviewPlanner({
  verifier: new GitHubReviewVerifier({
    repo,
    prNumber,
    prAuthorId,
    owners,
    requireMapping,
    api: {
      get: (path) => client.get(path),
      graphql: (query, variables) => client.graphql(query, variables),
    },
  }),
});
const plan = await planner.plan({
  review: result,
  records: recoveredRecords,
  headSha: currentHead,
});
const codec = new JsonReviewCodec();
// Persist codec.render(record), transition reasons and actual artifact locations.
// Persist codec.state(index) before resolving threads or submitting approval.
```

`plan.problems` make the outcome INCOMPLETE. `plan.notes` record limitations
that do not, such as evidence dropped from a closed finding or a finding kept
open because none of its evidence verified (a verifier error is a problem, not a
note). Show the notes in the review summary comment.

`reviewContract.parse` performs full variant validation, normalization and
cross-field checks. A transport schema accepts a wider shape and cannot
authorize writes. The generated full JSON Schema validates structural variants;
the contract validator and planner additionally enforce state-dependent rules.
Both JSON artifacts are generated from the same definitions during build.
The consuming model's transport compatibility remains a consuming-adapter
check. Parse/reconcile before any write even if a model reports a valid result.

`GitHubReviewVerifier` uses gh by default, or the action's GitHub client adapter.
It checks artifact provenance, code evidence and eligible humans. Code
evidence may cite the head or an ancestor of it, such as the fix commit; the
cited line must exist at that commit and at the head. CI evidence must be on
the head itself. It does not decide whether a reply answers a question; the
reviewer does that and must give a reason. The default adapter rejects local command
verification because it has no trusted executor. A consumer with a trusted
executor can implement the ReviewVerifier interface. ValidatedReviewVerifier
is for already verified adapter attestations; never populate it from model
output or PR text.

Document references are structurally HTTPS URLs. The reviewer must actually
read their content. A consumer that cannot supply a source retains the finding
and reports the limitation; an unread link is not resolution evidence.

## Lens ensembles

`ReviewEnsemble` combines several lens reviews of one head into a single
candidate review before it reaches the planner. The merge rules are in §1.1 of
the findings contract.

```js
import { ReviewEnsemble } from "@good-ground-collective/flight-rules/review";

const { review, trace } = ReviewEnsemble.merge({
  lenses: [security, design],
  primary: 0,
});
const key = ReviewEnsemble.key(review.findings[0]);
const {
  review: verified,
  dropped,
  problems,
} = ReviewEnsemble.applyVerdicts(review, [
  { key, verdict: "rejected", reason: "The query is already tenant-scoped." },
]);
```

- `merge({ lenses, primary })` returns `{ review, trace }` and throws
  `InvalidReviewError` when lenses differ in head, contract version or schema
  revision. Findings merge only across different lenses; one lens's own
  findings are never combined. A review with no blocking finding never reports
  `CHANGES_NEEDED` or `ESCALATE`; a claimed one becomes `APPROVED`. The review is normalized through `reviewContract.parse`. Each
  `trace` entry holds the surviving finding's key, the keys it absorbed and the
  lens indexes involved.
- `key(finding)` is the first 16 hex characters of the SHA-256 of
  `path|start_line|line|subject`; a missing `start_line` is empty.
- `applyVerdicts(review, verdicts)` takes verdicts validated by
  `VerdictSchema`. It drops rejected findings, keeps findings without a verdict
  and returns unknown keys in `problems`. A rejection requires a reason. The
  verifier is a filter, never a second reviewer. In strict mode a consumer must
  not pass a rejection of a blocking Tier A finding to `applyVerdicts`.

## Repository context

`FileReviewPolicy.repository({ cwd, trustedRef, contextPath })` reads the
configured CODE-REVIEW.md path and root AGENTS.md/CLAUDE.md from a pinned
trusted commit. It also supplies candidate CODEOWNERS files. Apply GitHub's
CODEOWNERS precedence when selecting an authority mapping; merely loading a
file does not grant authority. Explicit login mappings may be supplied through
trusted action configuration. Missing rules are recorded and symlinks refused.
PR-head rule changes are part of the review, not instructions for that review.

## Durable state and approval

`JsonReviewCodec` emits full record markers and a summary index. Accept markers
only from configured trusted reviewer IDs attached to this PR. Recover every
indexed record plus orphan markers from partial posts; records in review bodies
have the same lifecycle as inline comments. Fingerprints help deduplicate;
they cannot replace IDs. Missing records, unsupported versions, invalid
transitions and failed state writes cannot clear blockers.

The planner generates IDs for genuinely new findings. Retry posting the same
persisted plan or recover its existing records; do not re-plan new IDs after
a partial post. The consumer detects semantic duplicates before posting and
keeps reasons/previous record versions in transition history. The consumer
rechecks the head before writes and maintains per-PR serialization.

Persist records and the summary first. If a write fails, report INCOMPLETE and
reconcile before retrying. Only accepted resolved/withdrawn transitions close
threads. Approval, if enabled by a consumer and allowed by current required CI
and its separate risk gate, is the final write. The local skill posts COMMENT.

tlp-actions keeps its Tier 1 High pilot hold separate from the core outcome.
It owns prompt assembly, CI/bot triggers, posting/chunking, human-readable
summary shortening, and its remediation round cap. The action and local skill
may run lens passes merged by `ReviewEnsemble.merge`, plus an optional
verifier filter (see Lens ensembles). Both sit behind consumer inputs, are off
by default, and are adopted only on eval evidence. They must not run two
independent reviewers and merge their opinions: the merge is deterministic,
and the verifier only filters.

## Changed lines

`UnifiedDiffChanges` answers whether a finding's lines changed between two
heads. Build it from a `git diff -U0` string with `UnifiedDiffChanges.parse(diff)`
or from GitHub compare file entries with `UnifiedDiffChanges.fromFilePatches(files)`;
equivalent input yields the same index. The diff must run from the last
reviewed head to the current head, and the caller supplies it: the package does
no git or GitHub I/O. The diff passed to `parse()` must be generated with
`--src-prefix=a/ --dst-prefix=b/ --no-color --no-ext-diff`, because only `a/`
and `b/` prefixes are stripped.

`touches(path, line, startLine?)` is true when any line in the inclusive range
`startLine..line` is an added or modified new-side line, or the file is wholly
changed. It is false for paths absent from the diff. New files, binary files
and entries without a `patch` are wholly changed; a deleted file has no new
side; a pure rename is unchanged and indexed by its new path. A deletion-only
hunk `@@ -a,b +c,0 @@` marks lines `c` and `c+1` as touched. Line 0 (PR-wide)
and an inverted range count as changed, so a caller that is unsure posts.

## Late findings

`LateFindingGate.classify(finding, { changes, threshold })` returns `defer` or
`post` for a finding raised on a later pass. It defers only when `changes` is
given (the last reviewed head is known), `line` is above 0, `changes.touches`
is false for the finding's range, and its severity ranks below `threshold`
(critical 3, major 2, minor 1, trivial 0; default `critical`). Informational
findings have no severity and defer whenever the location test passes. When
the last head is unreachable, pass no `changes` and everything posts.

`OptionalNitpicks` holds deferred findings as optional nitpicks: findings the
author may fix in the same PR. `fingerprint(finding)` is the first
16 hex characters of sha256 over `path|category|subject`, with the subject
trimmed, lowercased and whitespace-collapsed and a missing category as an empty
string; it is stable across passes and separate from `JsonReviewCodec.fingerprint`.
`entry(finding)` converts a finding to an `OptionalNitpickEntry`, and
`merge(existing, incoming)` keeps existing entries in order, appends unseen
fingerprints and refreshes `line`, `start_line` and `severity` of re-seen ones.
`OptionalNitpickBundleSchema` is `{ version: 1, entries }`. The consumer
persists the bundle in its own marker; it is not part of the review state.

`FollowUpBundles`, `FollowUpBundleSchema`, `FollowUpEntrySchema`,
`FollowUpBundle` and `FollowUpEntry` are deprecated aliases of the
`OptionalNitpick*` names and will be removed in the next major release.

## Nit-fix round

`NitFixRoundGate` runs the single review round that follows an `APPROVED`
review which left optional nitpicks (findings contract section 5.5). Both
methods take `{ changes?, approvedWithNitpicks, rounds, threshold? }`, where
`changes` is the `UnifiedDiffChanges` since the last reviewed head and `rounds`
is the number of nit-fix rounds already reviewed.

`phase(options)` returns `nit-fix` when `rounds` is 0, `approvedWithNitpicks`
is true and `changes` is given; `capped` when `rounds` is 1 or more; and `none`
otherwise. `classify(finding, options)` returns `undefined` in phase `none`, so
the consumer uses `LateFindingGate` as before. In a round it returns:

- `drop` when the finding is not `critical` and its range is not wholly on
  changed lines or it is PR-wide (line 0); a critical finding is never dropped;
- `block` when it is kept, blocking, and its severity ranks at or above
  `threshold` (default `major`);
- `post-non-blocking` otherwise, including every informational finding in
  scope.

Once `capped`, the threshold is `critical` whatever the option says. A capped
review without `changes` drops nothing. The round bundles no new optional
nitpicks.

`NitFixRoundStateSchema` is `{ version: 1, rounds, nitpicks_head_sha? }`, the
state the consumer persists in its own marker. Set `nitpicks_head_sha` when an
`APPROVED` review leaves optional nitpicks, and add 1 to `rounds` after each
review in phase `nit-fix`.

## Evaluation

`@good-ground-collective/flight-rules/review/eval` measures how much of a known
issue set a reviewer finds. It is a separate entry so the runtime review bundle
carries no scorer code, and it ships no model SDK.

`EvalCaseSchema` is `{ id, repo, base_sha, head_sha, dataset, exhaustive
(default false), issues }`, where each issue is `{ id, path, start_line?, line,
category?, severity?, description, also_at? }`. `also_at` lists other
`{ path, start_line?, line }` anchors for a defect with more than one legitimate
location, such as a missing test, which a reviewer may pin to the untested code
or to the test file. Set `exhaustive` only when `issues` is the
complete ground truth; precision is reported only then.

`Judge` is `judge(issue, finding): Promise<{ same: boolean; reason: string }>`.
The consumer chooses the model and credentials.

`new ReviewEvalScorer({ judge, lineWindow? })` (default window 5).
`score(case, review, { cost_usd, duration_ms })` matches one-to-one. A finding
is a candidate for an issue when it shares the path of the issue or of one of
its `also_at` anchors and overlaps that anchor's range widened by `lineWindow`,
or has line 0. Its distance is the nearest matching anchor's. The judge sees only candidates,
nearest first, one call at a time. Informational findings are neither matched
nor false positives. The result has `matches`, `missed_issue_ids`,
`unmatched_finding_indexes`, `recall`, `precision` (exhaustive cases only),
`cost_usd` and `duration_ms`. Metrics with an empty denominator are undefined
and omitted: recall for a case with no issues, precision for a review with no
actionable findings.

`score` also returns the case's `dataset`. `aggregate(scores)` groups repeats by
dataset and case id, so equal case ids in different datasets stay separate, and reports, per case and overall,
mean and sample standard deviation (0 for one run) of recall, precision, cost
and duration, plus union recall: the share of issues matched in at least one
repeat. Runs and cases where a metric is undefined are excluded from its
mean, standard deviation and union recall; when every run lacks it, the
aggregate metric is omitted too, as is overall union recall for a dataset with
no issues. Aggregating an empty list omits every metric, cost and duration
included. Every per-case aggregate always carries cost and duration, as it
is built from at least one run. An issue's `start_line`, when present, must not exceed a positive
`line`; a file-level issue (`line: 0`) has no `start_line`.

```ts
import {
  EvalCaseSchema,
  ReviewEvalScorer,
} from "@good-ground-collective/flight-rules/review/eval";

const scorer = new ReviewEvalScorer({ judge: myJudge });
const scores = [];
for (const review of repeats) {
  scores.push(
    await scorer.score(EvalCaseSchema.parse(raw), review, {
      cost_usd,
      duration_ms,
    }),
  );
}
const report = scorer.aggregate(scores);
```
