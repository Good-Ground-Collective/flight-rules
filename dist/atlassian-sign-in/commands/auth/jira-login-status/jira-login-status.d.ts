/** Tells a person what the saved Jira login is and whether commands here use it. */
export interface JiraLoginStatus {
    /** Fails, after saying what is known, when nobody is signed in or the login cannot be used. */
    run(): Promise<void>;
}
