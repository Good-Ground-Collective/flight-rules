import type { JiraConnection } from "./jira-connection.schema.js";
export interface MissingJiraCredential {
    /** What to set, as listed in check output. */
    name: string;
    /** The full sentence for a command that cannot go on without it. */
    message: string;
}
export type JiraSignIn = "API token" | "OAuth token";
export type JiraConnectionResolution = {
    kind: "connected";
    connection: JiraConnection;
    signIn: JiraSignIn;
} | {
    kind: "missing";
    missing: [MissingJiraCredential, ...MissingJiraCredential[]];
};
