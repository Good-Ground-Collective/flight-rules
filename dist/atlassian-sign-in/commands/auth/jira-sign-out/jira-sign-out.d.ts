/** Removes the saved Jira login from this computer. */
export interface JiraSignOut {
    /** Succeeds also when nobody is signed in. */
    run(): Promise<void>;
}
