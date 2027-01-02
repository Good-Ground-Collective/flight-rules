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
  /** The secret the login is renewed with, from wherever the login says it is kept. */
  verifier(login: JiraLogin): Promise<string>;
  /**
   * Saves a new sign-in in place of any earlier one, and says in the result where its verifier
   * went. When it cannot be saved, the earlier login stays.
   */
  replace(login: NewJiraLogin): Promise<JiraLogin>;
  /** Saves a change to the login in hand, such as a renewal. The keychain is not touched. */
  update(login: JiraLogin): Promise<void>;
  /** Signs out: removes the file, then the keychain entry. Does nothing when nobody is signed in. */
  remove(): Promise<void>;
}
