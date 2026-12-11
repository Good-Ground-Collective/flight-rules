import { z } from 'zod';
import type { PullRequestHost } from './pull-request-host.js';
declare const PropsSchema: z.ZodObject<{
    getPrHost: z.ZodOptional<z.ZodCustom<() => PullRequestHost, () => PullRequestHost>>;
    getPrHostFor: z.ZodOptional<z.ZodCustom<(repository: string) => PullRequestHost, (repository: string) => PullRequestHost>>;
    repository: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type PullRequestHostSelectorProps = z.input<typeof PropsSchema>;
/**
 * Chooses the pull request host for a repository: `getPrHostFor` when it exists, otherwise `getPrHost` for
 * the configured `repo` or a repository that is not named (null). Anything else has no host.
 */
export declare class PullRequestHostSelector {
    private readonly props;
    constructor(props: PullRequestHostSelectorProps);
    /** The host for the repository, or undefined when none is configured for it; the caller names the failure. */
    select(repository: string | null): PullRequestHost | undefined;
}
export {};
