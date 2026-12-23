import type { FindingRecord } from '../../code-review/review.schema.js';
import type { PullRequestTemplate } from '../../git/pr-template/pr-template.js';
import type { PullRequestSignals, PullRequestSignalsOptions, PullRequestStatus } from './pull-request-signals.schema.js';
/** An attachment the pull request was opened without, and why it could not be sent. */
export interface UnsentAttachment {
    attachment: string;
    reason: string;
}
export interface CreatedPullRequest {
    number: number;
    url: string;
    /** Present only when some attachments did not reach the opened pull request. */
    unsentAttachments?: UnsentAttachment[];
}
export interface PullRequestComment {
    url: string;
}
export interface ReviewThreadReply {
    /** GraphQL node id of the new comment. */
    id: string;
    url: string;
}
export interface OpenPullRequest {
    ticket: string;
    number: number;
    url: string;
    headRefName: string;
    baseRefName: string;
    title: string;
}
export interface ReviewThreadComment {
    id: string;
    url: string;
    /** Login with any `[bot]` suffix removed. */
    authorLogin: string;
    authorType: 'User' | 'Bot';
    body: string;
    createdAt: string;
    /** True when the account running the command wrote this comment. */
    viewerDidAuthor: boolean;
}
export interface ReviewThread {
    /** GraphQL node id. */
    id: string;
    path: string;
    line: number | null;
    originalLine: number | null;
    isResolved: boolean;
    isOutdated: boolean;
    /** True when the thread has more comments than were fetched. */
    commentsTruncated: boolean;
    comments: ReviewThreadComment[];
    /** Parsed from the root comment only, and only when its author is a trusted author. */
    finding: FindingRecord | null;
    /** Set when the root comment of a trusted author carries a malformed finding marker. */
    markerError: string | null;
}
export interface PullRequestThreadsHeader {
    number: number;
    url: string;
    title: string;
    body: string;
    headRefName: string;
    headRefOid: string;
    baseRefName: string;
    authorLogin: string;
}
export interface PullRequestThreads {
    pullRequest: PullRequestThreadsHeader;
    threads: ReviewThread[];
}
export interface ListReviewThreadsOptions {
    /**
     * Authors whose root comments may carry finding markers; with none, no marker is parsed.
     * An entry ending in `[bot]` (e.g. `coderabbit[bot]`) trusts only the Bot with that login;
     * any other entry trusts the User and the Bot with that exact login.
     */
    trustedAuthors: readonly string[];
}
/** Per-login outcome of asking for reviewers on an existing pull request. */
export interface ReviewerRequestResult {
    number: number;
    requested: string[];
    failed: {
        login: string;
        error: string;
    }[];
}
/** Where a merge request landed, read from the pull request after the call. */
export type MergeOutcome = 'merged' | 'queued' | 'auto-merge-enabled';
export interface MergePullRequestOptions {
    method: 'squash' | 'merge' | 'rebase';
    /** The head commit that was evaluated; the host refuses to merge any other head. */
    expectedHeadOid: string;
    deleteBranch: boolean;
    /** Message body for the squash or merge commit; the subject is left to the host. Ignored for a rebase. */
    body?: string;
}
/** GitHub's answer to asking for a branch to be brought up to date with its base. */
export interface UpdateBranchResult {
    status: 'accepted' | 'rejected';
    message: string;
}
export interface RerunReviewOptions {
    /** Login from the merge policy; with the word "review", it picks the reviewer's checks by name. */
    reviewer?: string | undefined;
}
export interface RerunReview {
    number: number;
    headSha: string;
    runId: number;
    checkName: string;
    /** The attempt the re-run started: the run's attempt before it, plus one. */
    attempt: number;
}
export interface PullRequestEdit {
    title?: string;
    body?: string;
}
export interface EditedPullRequest {
    number: number;
    url: string;
}
/** Files to attach beside a PR or comment body, each formatted as `<path>#<caption>` and passed straight through to the hosting CLI. */
export interface PullRequestAttachOptions {
    attach?: readonly string[];
}
/**
 * Opens pull requests and posts comments on the code host, reusing the same
 * repo the CLI is configured against. PR hosting is deliberately separate
 * from TaskTracker: where code lives can differ from where tickets live
 * (GitHub PRs + Jira tickets is a supported combination).
 */
export interface PullRequestHost {
    createPullRequest(input: PullRequestTemplate, options?: PullRequestAttachOptions): Promise<CreatedPullRequest>;
    commentOnPullRequest(number: number, body: string, options?: PullRequestAttachOptions): Promise<PullRequestComment>;
    /** Replaces the title, the body or both of an existing pull request; whatever is not given stays as it is. */
    editPullRequest(number: number, changes: PullRequestEdit): Promise<EditedPullRequest>;
    /** Returns every open PR matched to each ticket id, so a ticket with several PRs shows all of them. */
    listOpenPullRequestsForTickets(ticketIds: readonly string[]): Promise<OpenPullRequest[]>;
    /**
     * Signals for the open PRs and the PRs merged into the default branch matched to each ticket, read in one batch.
     * Each state is searched within its 200 most recent PRs, so a ticket whose PR merged before that window reads as having no PR.
     */
    pullRequestSignalsForTickets(ticketIds: readonly string[], options: PullRequestSignalsOptions): Promise<PullRequestSignals[]>;
    /** Signals for one PR by number, whatever its state. */
    pullRequestSignals(number: number, options: PullRequestSignalsOptions): Promise<PullRequestStatus>;
    /** Merges one PR pinned to `expectedHeadOid`, never as an administrator, and reports whether it merged, queued or enabled auto-merge. */
    mergePullRequest(number: number, options: MergePullRequestOptions): Promise<MergeOutcome>;
    /**
     * Asks the host to merge the base into the PR branch itself, pinned to `expectedHeadSha`. A refusal because the head
     * moved or the merge conflicts comes back as `rejected` with the host's message; other failures throw.
     */
    updateBranch(number: number, expectedHeadSha: string): Promise<UpdateBranchResult>;
    /** Message headline (first line) and body (everything after it) of every commit on the PR, oldest first. The host's list endpoint returns at most 250 commits. */
    commits(number: number): Promise<Array<{
        headline: string;
        body: string;
    }>>;
    /** Name of the repository's default branch, the base a non-stacked PR targets. */
    defaultBranch(): Promise<string>;
    /** Attempts every login and reports each outcome rather than stopping at the first failure. */
    requestReviewers(number: number, logins: readonly string[]): Promise<ReviewerRequestResult>;
    /**
     * Re-runs the Actions run behind the reviewer's check on the PR head and reports the attempt it started. Fails with a
     * named error when the head has no reviewer check, none that ran in an Actions run, or runs whose reviewer check
     * names differ (runs that carry the same names re-run the newest).
     */
    rerunReview(number: number, options: RerunReviewOptions): Promise<RerunReview>;
    /** Every review thread, resolved and outdated included, since neither state proves a finding closed. */
    listReviewThreads(number: number, options: ListReviewThreadsOptions): Promise<PullRequestThreads>;
    /** Posts one reply in an existing review thread by its GraphQL node id. Never resolves the thread. */
    replyToReviewThread(threadId: string, body: string): Promise<ReviewThreadReply>;
    /** Resolves one review thread by its GraphQL node id. The caller decides whether it may be resolved. */
    resolveReviewThread(threadId: string): Promise<void>;
}
