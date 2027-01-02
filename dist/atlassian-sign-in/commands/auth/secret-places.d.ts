import type { JiraLogin } from "../../jira-login/jira-login.schema.js";
/** Where a login's secret is kept, as told to the person. */
export declare const secretPlaces: Record<JiraLogin["verifier"]["keptIn"], string>;
