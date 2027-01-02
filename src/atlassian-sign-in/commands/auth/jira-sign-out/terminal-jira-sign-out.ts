import { UnremovedJiraKeychainEntryError } from "../../../jira-login/jira-login-errors.js";
import type { JiraLoginStore } from "../../../jira-login/jira-login-store.js";
import { FileLoginLock } from "../../../login-lock/file-login-lock.js";
import type { JiraSignOut } from "./jira-sign-out.js";
import { TerminalJiraSignOutPropsSchema, type TerminalJiraSignOutProps } from "./terminal-jira-sign-out.schema.js";

const removeAccess =
  "Atlassian still lists the app you approved. To remove its access, which covers every site, open https://id.atlassian.com/manage-profile/apps and remove it from your Connected apps.";

/** Signs out under the login lock, so that a renewal underway cannot save the login again. */
export class TerminalJiraSignOut implements JiraSignOut {
  private readonly store: JiraLoginStore;
  private readonly lockWaitMs: number;
  private readonly output: NodeJS.WritableStream;

  constructor(props: TerminalJiraSignOutProps) {
    const parsed = TerminalJiraSignOutPropsSchema.parse(props);
    this.store = parsed.store;
    this.lockWaitMs = parsed.lockWaitMs;
    this.output = parsed.output;
  }

  async run(): Promise<void> {
    const lock = new FileLoginLock({ loginPath: this.store.path() });

    try {
      const signedIn = await lock.exclusive({ waitMs: this.lockWaitMs, action: () => this.removeAndReportSignedIn() });
      if (!signedIn) {
        this.tell("Nobody is signed in to Jira.");
        return;
      }
    } catch (error) {
      if (error instanceof UnremovedJiraKeychainEntryError) this.tell(removeAccess);
      throw error;
    }

    this.tell(`Signed out of Jira: the login was removed from this computer.\n${removeAccess}`);
  }

  /** Whether anyone was signed in. */
  private async removeAndReportSignedIn(): Promise<boolean> {
    const login = await this.store.read();
    await this.store.remove();
    return login !== undefined;
  }

  private tell(message: string): void {
    this.output.write(`${message}\n`);
  }
}
