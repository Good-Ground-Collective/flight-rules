import { type GhCliGitHubLoginProps } from "./gh-cli-github-login-props.schema.js";
import type { GitHubLogin } from "./github-login.js";
/**
 * Asks the `gh` CLI for the token of its github.com login. The host is always
 * named, so a GitHub Enterprise token is never handed out. The token is held
 * until dropped, and requests made while `gh` is running share that run. `gh`
 * is given no time limit: stopping it while it renews a token can lose the
 * stored login.
 *
 * A set `GH_TOKEN`, even a placeholder, means the environment has already
 * decided what `gh` may use, so the login behind it is left alone.
 */
export declare class GhCliGitHubLogin implements GitHubLogin {
    private readonly env;
    private readonly execFile;
    private readonly secrets;
    private held;
    private pending;
    constructor(props: GhCliGitHubLoginProps);
    token(): Promise<string>;
    dropToken(): void;
    seenSecrets(): string[];
    private refusal;
    private askGh;
    /** Each run of characters counts on its own, because any one of them may be a token repeated elsewhere. */
    private remember;
    /** The original error is left behind because it carries stdout, which may hold a token. */
    private failureReason;
}
