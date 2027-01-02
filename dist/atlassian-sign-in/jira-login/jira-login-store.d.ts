import type { JiraLogin, NewJiraLogin } from "./jira-login.schema.js";
/**
 * The one saved Jira login of this computer account. Nothing is held in memory, so each call
 * sees what other processes saved. The methods that change the login are to be called under the
 * login lock.
 */
export interface JiraLoginStore {
    /** Where the login file is, whether or not anyone is signed in. */
    path(): string;
    /** The saved login, or `undefined` when nobody is signed in. The keychain is not asked. */
    read(): Promise<JiraLogin | undefined>;
    /** {@link read} for a caller that cannot wait, such as one deciding how to sign in. */
    readSync(): JiraLogin | undefined;
    /** The secret the login is renewed with, from wherever the login says it is kept. */
    verifier(login: JiraLogin): Promise<string>;
    /**
     * Saves a new sign-in in place of any earlier one, and says in the result where its verifier
     * went: a keychain that cannot keep it leaves it to the file where the store allows that. When
     * the login cannot be saved, the earlier one stays, and the keychain is asked to delete the new
     * entry.
     */
    replace(login: NewJiraLogin): Promise<JiraLogin>;
    /**
     * Saves a change to the saved login, such as a renewal. Refuses one when nobody is signed in,
     * when it is of another sign-in than the saved one, or when it would keep the verifier
     * somewhere else. The keychain is not touched.
     */
    update(login: JiraLogin): Promise<void>;
    /**
     * Signs out: removes the file and what a save that was cut short left beside it, then the
     * keychain entry. With nobody signed in, only such leftovers are removed.
     */
    remove(): Promise<void>;
}
