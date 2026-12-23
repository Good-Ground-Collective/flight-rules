import { z } from 'zod';
import type { ExecFileFn } from './exec-file.js';
import { type PullRequestBuilder, type PullRequestTemplate } from '../../git/pr-template/pr-template.js';
import type { CreatedPullRequest, EditedPullRequest, ListReviewThreadsOptions, MergeOutcome, MergePullRequestOptions, OpenPullRequest, PullRequestAttachOptions, PullRequestComment, PullRequestEdit, PullRequestHost, PullRequestThreads, RerunReview, RerunReviewOptions, ReviewerRequestResult, ReviewThreadReply, UpdateBranchResult } from './pull-request-host.js';
import type { PullRequestSignals, PullRequestSignalsOptions, PullRequestStatus } from './pull-request-signals.schema.js';
declare const GhPullRequestHostPropsSchema: z.ZodObject<{
    repo: z.ZodString;
    cwd: z.ZodOptional<z.ZodString>;
    env: z.ZodOptional<z.ZodCustom<NodeJS.ProcessEnv, NodeJS.ProcessEnv>>;
    githubToken: z.ZodOptional<z.ZodCustom<() => Promise<string | undefined>, () => Promise<string | undefined>>>;
    evictGithubToken: z.ZodOptional<z.ZodCustom<() => void, () => void>>;
}, z.core.$strip>;
export type GhPullRequestHostProps = z.input<typeof GhPullRequestHostPropsSchema> & {
    builder?: PullRequestBuilder;
    execFileFn?: ExecFileFn;
};
/** gh printed no recognizable pull request URL on stdout, so the create/comment result cannot be reported back to the caller. */
export declare class GhOutputParseError extends Error {
    name: string;
    constructor(stdout: string);
}
/** Large enough for a batch of discussion-heavy pull requests; execFile's 1 MiB default overflows. */
export declare const defaultMaxBuffer: number;
/**
 * Opens pull requests and posts comments by shelling out to the `gh` CLI, so
 * screenshots and video reach a PR through `--attach` — an upload path
 * Octokit cannot reach. When `githubToken` is supplied, an installation token
 * is overlaid as GH_TOKEN on each gh child's environment only (never on
 * `process.env`), and a 401 evicts the cached token and retries once. Without
 * `githubToken`, gh's own keyring or the inherited GH_TOKEN/GITHUB_TOKEN is used.
 */
export declare class GhPullRequestHost implements PullRequestHost {
    private readonly repo;
    private readonly issueRefs;
    private readonly builder;
    private readonly codec;
    private readonly execFile;
    private readonly actsAsApp;
    private readonly signalReader;
    private readonly rerunner;
    private readonly branchUpdater;
    private readonly attachmentUploader;
    private readonly bodyFiles;
    constructor(props: GhPullRequestHostProps);
    createPullRequest(input: PullRequestTemplate, options?: PullRequestAttachOptions): Promise<CreatedPullRequest>;
    commentOnPullRequest(number: number, body: string, options?: PullRequestAttachOptions): Promise<PullRequestComment>;
    editPullRequest(number: number, changes: PullRequestEdit): Promise<EditedPullRequest>;
    listOpenPullRequestsForTickets(ticketIds: readonly string[]): Promise<OpenPullRequest[]>;
    pullRequestSignalsForTickets(ticketIds: readonly string[], options: PullRequestSignalsOptions): Promise<PullRequestSignals[]>;
    pullRequestSignals(number: number, options: PullRequestSignalsOptions): Promise<PullRequestStatus>;
    mergePullRequest(number: number, options: MergePullRequestOptions): Promise<MergeOutcome>;
    updateBranch(number: number, expectedHeadSha: string): Promise<UpdateBranchResult>;
    commits(number: number): Promise<Array<{
        headline: string;
        body: string;
    }>>;
    defaultBranch(): Promise<string>;
    requestReviewers(number: number, logins: readonly string[]): Promise<ReviewerRequestResult>;
    rerunReview(number: number, options: RerunReviewOptions): Promise<RerunReview>;
    listReviewThreads(number: number, options: ListReviewThreadsOptions): Promise<PullRequestThreads>;
    replyToReviewThread(threadId: string, body: string): Promise<ReviewThreadReply>;
    resolveReviewThread(threadId: string): Promise<void>;
    private pullRequestQuery;
    private toReviewThread;
    /**
     * GitHub reports a Bot author as `name` in GraphQL and `name[bot]` in REST, so a Bot matches either form of its
     * login; a `name[bot]` entry never matches a User.
     */
    private isTrusted;
    private listPullRequestsByState;
    private matchTickets;
    /**
     * The id this repository's branches and titles carry for a ticket: an issue of this very repository,
     * written `n`, `#n` or `owner/repo#n`, is its bare number; any other id is left as it is. The match keeps
     * the original id, so tickets sharing a number (`7` and `acme/web#7`) each get the pull request.
     */
    private branchTicketId;
    private escapeRegExp;
    private runCreate;
    private parseCreated;
    /**
     * A `gh api` call is an idempotent read or a request GitHub rejected before acting, so a 401 is always safe to
     * repeat with a fresh token even when stdout holds a JSON error body. Any other subcommand that already printed
     * output did visible work (such as creating a pull request before a failed `--attach` upload), and repeating it
     * would duplicate that work.
     */
    private mayRetryAfterUnauthorized;
    private isUnauthorized;
}
export {};
