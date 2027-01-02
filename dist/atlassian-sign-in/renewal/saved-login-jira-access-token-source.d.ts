import type { RenewingJiraAccessTokenSource } from "./renewing-jira-access-token-source.js";
import { type SavedLoginJiraAccessTokenSourceProps } from "./saved-login-jira-access-token-source.schema.js";
/**
 * Gives the saved login's access token, renewing the login when it is about to expire. One process
 * at a time renews, under the login lock, and saves the new login before letting go of it. Nothing
 * is held in memory between calls, because another process may have renewed or signed out.
 */
export declare class SavedLoginJiraAccessTokenSource implements RenewingJiraAccessTokenSource {
    private readonly store;
    constructor(props: SavedLoginJiraAccessTokenSourceProps);
    accessToken(refused?: string): Promise<string>;
    private savedLogin;
    private stillWorks;
    /**
     * The token to give without asking the service, or `undefined` when the login is to be renewed.
     * Throws when no renewal may be asked for and there is no token to give: the login has ended, or
     * the wait after an unanswered renewal is not over.
     */
    private tokenWithoutRenewal;
    /** Why no renewal may be asked for: the login has ended, or the wait after an unanswered renewal is not over. */
    private unusableLoginError;
    /** A renewal that fails for any reason but an ended login leaves a token that still works in use. */
    private renew;
    private workingToken;
    private renewHeld;
    /**
     * The service keeps accepting the previous login for 10 minutes after renewing it, so a renewal
     * whose answer is lost or not saved can be asked for again within that time.
     */
    private saveRenewal;
    /** A failure to save is dropped: at worst the service is asked again, and what it answered is what matters. */
    private saveFailure;
}
