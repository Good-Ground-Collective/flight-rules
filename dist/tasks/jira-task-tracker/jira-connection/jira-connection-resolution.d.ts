import type { JiraApiTokenVariable } from "../../../shared/env.js";
import type { JiraConnection } from "./jira-connection.schema.js";
export interface MissingJiraCredential {
    /** What to set, as listed in check output. */
    name: string;
    /** The full sentence for a command that cannot go on without it. */
    message: string;
}
export type JiraOAuthTokenVariable = "JIRA_OAUTH_TOKEN_FILE" | "JIRA_OAUTH_TOKEN";
/** How a command signs in, and the variable that chose it where a variable did, as named in messages. */
export type JiraSignIn = {
    method: "API token";
    variable: JiraApiTokenVariable;
} | {
    method: "OAuth token";
    variable: JiraOAuthTokenVariable;
} | {
    method: "saved login";
};
export type JiraConnectionResolution = {
    kind: "connected";
    connection: JiraConnection;
    signIn: JiraSignIn;
} | {
    kind: "missing";
    missing: [MissingJiraCredential, ...MissingJiraCredential[]];
    /** Absent while no token is set and no login is saved. */
    signIn?: JiraSignIn;
    /** Says what signs in without the missing token and email, where something does. */
    insteadOfToken?: string;
};
