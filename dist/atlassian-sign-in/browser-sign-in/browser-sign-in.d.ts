import type { JiraLogin, NewJiraLogin } from "../jira-login/jira-login.schema.js";
import type { SignInAttempt } from "./sign-in-attempt.js";
import type { ApprovedSite } from "./site-directory/site-directory.js";
/** What the person approved in the browser. Nothing of it is saved yet. */
export type SignInApproval = Omit<NewJiraLogin, "sites"> & {
    sites: ApprovedSite[];
};
export interface SignInRequest {
    /** The port the browser is sent back to; any free one when left out. */
    port?: number | undefined;
}
/**
 * Signs a person in to Jira through their browser. It prints nothing, asks nothing and opens no
 * browser, so that any caller can hold the conversation its own way.
 */
export interface BrowserSignIn {
    /** Begins an attempt. Fails before a browser is involved when the saved login cannot be replaced. */
    start(request?: SignInRequest): Promise<SignInAttempt>;
    /** Saves the approval as this computer account's login, with the chosen site first. */
    save(approval: SignInApproval, cloudId: string): Promise<JiraLogin>;
}
