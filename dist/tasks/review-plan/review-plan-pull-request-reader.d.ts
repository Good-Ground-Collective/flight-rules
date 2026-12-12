import { z } from 'zod';
import type { OpenPullRequest, PullRequestHost } from '../../pr/pull-request-host/pull-request-host.js';
declare const PropsSchema: z.ZodObject<{
    getPrHost: z.ZodOptional<z.ZodCustom<() => PullRequestHost, () => PullRequestHost>>;
    getPrHostFor: z.ZodOptional<z.ZodCustom<(repository: string) => PullRequestHost, (repository: string) => PullRequestHost>>;
    repository: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type ReviewPlanPullRequestReaderProps = z.input<typeof PropsSchema>;
export interface ReviewPlanTicket {
    id: string;
    repository?: string | null | undefined;
    trackerRepository?: string | undefined;
}
export interface ReviewPlanPullRequestReads {
    pullRequests: OpenPullRequest[];
    defaultBranch: string;
    defaultBranchByTicket: Record<string, string>;
    warnings: string[];
}
/**
 * Lists the open pull requests of the in-review tickets from the repository each ticket belongs to, one read
 * per repository (compared case-insensitively), concurrently. A ticket with no repository, or naming the
 * configured `repo`, belongs to the configured repository, unless a ticket names another repository: then
 * an unset ticket is left out with a warning, as the mission status does.
 *
 * The configured repository is read through `getPrHostFor(repo)` when it exists, never through `getPrHost`,
 * so the global `--repository` flag, which selects the host for `pr` commands only, does not redirect
 * review-plan reads. Without a configured `repo` the launch host (`getPrHost`) is read.
 *
 * A repository whose host is missing or whose read rejects does not stop the others: a warning names it and
 * its tickets are planned as having no open pull request. Warnings follow the order the repositories are
 * first seen in, after those for unset tickets. Only when no repository could be read at all is there no
 * default branch to judge stacking against, and the read throws PullRequestHostUnavailableError. The
 * reported default branch is the configured repository's when it was read, otherwise that of the first
 * repository read in name order.
 */
export declare class ReviewPlanPullRequestReader {
    private readonly props;
    constructor(props: ReviewPlanPullRequestReaderProps);
    read(tickets: readonly ReviewPlanTicket[], ids: readonly string[]): Promise<ReviewPlanPullRequestReads>;
    private groupByRepository;
    private hostSelector;
    private configured;
    private readGroup;
    private assemble;
}
export {};
