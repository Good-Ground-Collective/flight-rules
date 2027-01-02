import { type FileJiraLoginStoreProps } from "./file-jira-login-store.schema.js";
import type { JiraLoginStore } from "./jira-login-store.js";
import { type JiraLogin, type NewJiraLogin } from "./jira-login.schema.js";
/**
 * Keeps the login in `auth/jira.json` under the flight-rules home, readable by its owner only and
 * replaced whole. Where the verifier is kept in a keychain, the file alone cannot renew the login.
 *
 * On macOS it is always kept in the keychain, and a sign-in that cannot keep it there fails. Linux
 * has a keychain when `secret-tool` is on `PATH` and `DBUS_SESSION_BUS_ADDRESS` is set; the verifier
 * is in the file when there is none, or it cannot keep the verifier. Elsewhere it is in the file.
 */
export declare class FileJiraLoginStore implements JiraLoginStore {
    private readonly file;
    private readonly keychain;
    private readonly fallsBackToFile;
    constructor(props: FileJiraLoginStoreProps);
    path(): string;
    read(): Promise<JiraLogin | undefined>;
    readSync(): JiraLogin | undefined;
    verifier(login: JiraLogin): Promise<string>;
    replace(login: NewJiraLogin): Promise<JiraLogin>;
    update(login: JiraLogin): Promise<void>;
    remove(): Promise<void>;
    private systemKeychain;
    /**
     * Puts a new verifier in the keychain, and says where it is to be kept. A keychain that fails
     * has the new entry discarded, and then the file takes the verifier or the failure is thrown.
     */
    private keepVerifier;
    private removeEntry;
    private write;
    /**
     * Waits for an entry to be discarded only until the deadline, a `performance.now()` time. A
     * deletion that takes longer goes on by itself, under the keychain's own time limit.
     */
    private discardEntryBy;
    /** Tidies away an entry no login uses. A failure is dropped: it would hide how the save itself went. */
    private discardEntry;
}
