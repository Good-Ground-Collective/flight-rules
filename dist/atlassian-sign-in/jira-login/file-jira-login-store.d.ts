import { type FileJiraLoginStoreProps } from "./file-jira-login-store.schema.js";
import type { JiraLoginStore } from "./jira-login-store.js";
import { type JiraLogin, type NewJiraLogin } from "./jira-login.schema.js";
/**
 * Keeps the login in `auth/jira.json` under the flight-rules home, readable by its owner only and
 * replaced whole. On macOS the verifier is kept in the keychain, so the file alone cannot renew
 * the login; elsewhere it is in the file.
 */
export declare class FileJiraLoginStore implements JiraLoginStore {
    private readonly file;
    private readonly keychain;
    constructor(props: FileJiraLoginStoreProps);
    path(): string;
    read(): Promise<JiraLogin | undefined>;
    readSync(): JiraLogin | undefined;
    verifier(login: JiraLogin): Promise<string>;
    replace(login: NewJiraLogin): Promise<JiraLogin>;
    update(login: JiraLogin): Promise<void>;
    remove(): Promise<void>;
    private removeEntry;
    private write;
    /**
     * Waits for an entry to be discarded only as long as there is time left. A deletion that takes
     * longer goes on by itself, under the keychain's own time limit.
     */
    private discardEntryWithin;
    /** Tidies away an entry no login uses. A failure is dropped: it would hide how the save itself went. */
    private discardEntry;
}
