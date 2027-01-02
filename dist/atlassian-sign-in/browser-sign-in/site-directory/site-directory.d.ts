import type { NewJiraLogin } from "../../jira-login/jira-login.schema.js";
/** A Jira site the person approved, and whether they approved Confluence on it too. */
export type ApprovedSite = NewJiraLogin["sites"][number] & {
    confluence: boolean;
};
export interface SiteQuery {
    accessToken: string;
    signal: AbortSignal;
}
/** Says which sites an access token reaches. */
export interface SiteDirectory {
    /** The sites with Jira, each once; fails when there is none. */
    jiraSites(query: SiteQuery): Promise<ApprovedSite[]>;
}
