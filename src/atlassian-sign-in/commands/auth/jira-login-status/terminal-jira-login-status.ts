import { z } from "zod";
import type { Env } from "../../../../shared/env.js";
import { AbortableTimeLimit } from "../../../../shared/time-limit/abortable-time-limit.js";
import type { TimeLimit } from "../../../../shared/time-limit/time-limit.js";
import { JiraApiError } from "../../../../tasks/jira-task-tracker/jira-api-error.js";
import { JiraClient } from "../../../../tasks/jira-task-tracker/jira-client.js";
import { ConfluenceApprovalSchema } from "../../../../tasks/jira-task-tracker/jira-connection/confluence-scope.schema.js";
import { JiraSiteNotInLoginError } from "../../../../tasks/jira-task-tracker/jira-connection/jira-connection-errors.js";
import { ConfiguredJiraConnectionSource } from "../../../../tasks/jira-task-tracker/jira-connection/jira-connection-source.js";
import type { JiraLoginStore } from "../../../jira-login/jira-login-store.js";
import type { JiraLogin } from "../../../jira-login/jira-login.schema.js";
import { LoginLockBusyError } from "../../../login-lock/login-lock-errors.js";
import {
  ChangedJiraLoginError,
  EndedJiraLoginError,
  NoSavedJiraLoginError,
  UnavailableJiraSignInServiceError,
} from "../../../renewal/renewal-errors.js";
import { SavedLoginJiraAccessTokenSource } from "../../../renewal/saved-login-jira-access-token-source.js";
import { PrintableTextSchema } from "../printable-text.schema.js";
import { secretPlaces } from "../secret-places.js";
import type { JiraLoginStatus } from "./jira-login-status.js";
import { JiraPersonSchema } from "./jira-person.schema.js";
import {
  TerminalJiraLoginStatusPropsSchema,
  type TerminalJiraLoginStatusProps,
} from "./terminal-jira-login-status.schema.js";

/** What came of asking who the login belongs to: a name, why there is none, or what makes the login unusable. */
type PersonAnswer =
  | { kind: "named"; person: string }
  | { kind: "unnamed"; reason: string }
  | { kind: "unusable"; error: unknown };

/** What fetch's TypeError says when the connection fails, or breaks while the answer is read. */
const lostConnectionMessages = new Set(["fetch failed", "terminated"]);

/** Shows the login on stdout, with notices about what commands use instead or refuse on stderr. */
export class TerminalJiraLoginStatus implements JiraLoginStatus {
  private readonly store: JiraLoginStore;
  private readonly env: Env;
  private readonly configuredHost: string | undefined;
  private readonly tokenVariable: string | undefined;
  private readonly limit: TimeLimit;
  private readonly output: NodeJS.WritableStream;
  private readonly errorOutput: NodeJS.WritableStream;

  constructor(props: TerminalJiraLoginStatusProps) {
    const parsed = TerminalJiraLoginStatusPropsSchema.parse(props);
    this.store = parsed.store;
    this.env = parsed.env;
    this.configuredHost = parsed.configuredHost;
    this.tokenVariable = parsed.tokenVariable;
    this.limit = new AbortableTimeLimit({
      timeoutMs: parsed.requestTimeoutMs,
      expiryMessage: "Jira did not answer in time",
    });
    this.output = parsed.output;
    this.errorOutput = parsed.errorOutput;
  }

  async run(): Promise<void> {
    if (this.tokenVariable !== undefined) {
      this.tell(`${this.tokenVariable} is set, so commands use it instead of a saved login.`);
    }

    const login = await this.savedLogin();
    const answer: PersonAnswer =
      login.refusedAt === undefined ? await this.askWho(login) : { kind: "unusable", error: new EndedJiraLoginError() };

    const current = await this.savedLogin();
    this.show(current, answer);
    if (this.tokenVariable === undefined) this.tellWhatCommandsRefuse();

    if (current.refusedAt !== undefined) throw new EndedJiraLoginError();
    if (answer.kind === "unusable") throw answer.error;
  }

  private async savedLogin(): Promise<JiraLogin> {
    const login = await this.store.read();
    if (login === undefined) throw new NoSavedJiraLoginError();
    return login;
  }

  /**
   * Asks on the site chosen at sign-in, which is listed first. The login is renewed before that if
   * it has to be, so that the renewal is not cut short by Jira's time limit.
   */
  private async askWho(login: JiraLogin): Promise<PersonAnswer> {
    const source = new SavedLoginJiraAccessTokenSource({ store: this.store });

    try {
      await source.accessToken();
      const [{ host, cloudId }] = login.sites;
      const client = new JiraClient({ host, cloudId, accessToken: (refused) => source.accessToken(refused) });
      const person = await this.limit.run((signal) =>
        client.request<unknown>("GET", "/myself", undefined, undefined, signal),
      );
      return { kind: "named", person: JiraPersonSchema.parse(person) };
    } catch (error) {
      return this.classifyFailure(error);
    }
  }

  /** Nothing Jira wrote is repeated in a reason. */
  private classifyFailure(error: unknown): PersonAnswer {
    if (
      error instanceof UnavailableJiraSignInServiceError ||
      error instanceof ChangedJiraLoginError ||
      error instanceof LoginLockBusyError
    ) {
      return { kind: "unnamed", reason: error.message };
    }
    if (error instanceof JiraApiError) return { kind: "unnamed", reason: `Jira answered with status ${error.status}.` };
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return { kind: "unnamed", reason: "Jira did not answer in time." };
    }
    if (error instanceof TypeError && lostConnectionMessages.has(error.message)) {
      return { kind: "unnamed", reason: "Jira could not be reached." };
    }
    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      return { kind: "unnamed", reason: "Jira's answer did not name anyone." };
    }
    return { kind: "unusable", error };
  }

  private show(login: JiraLogin, answer: PersonAnswer): void {
    const reason = answer.kind === "unnamed" ? ` (${answer.reason})` : "";
    const person = answer.kind === "named" ? answer.person : `unknown${reason}`;
    const sites = login.sites.map((site) => PrintableTextSchema.parse(site.host)).join(", ");
    const confluence = ConfluenceApprovalSchema.parse(login.accessToken.scope) ? "approved" : "not approved";

    this.output.write(
      [
        `Person: ${person}`,
        `Sites: ${sites}`,
        `Confluence: ${confluence}`,
        `Secret: kept ${secretPlaces[login.verifier.keptIn]}`,
        `Last renewed: ${login.renewedAt}`,
        "",
      ].join("\n"),
    );
  }

  /** Says what a Jira command run here would fail with before sending anything. */
  private tellWhatCommandsRefuse(): void {
    const connections = new ConfiguredJiraConnectionSource({ loginStore: this.store });

    try {
      const resolution = connections.resolve({ jiraHost: this.configuredHost }, this.env);
      if (resolution.kind === "missing") this.tell(resolution.missing[0].message);
    } catch (error) {
      if (!(error instanceof JiraSiteNotInLoginError)) throw error;
      this.tell(PrintableTextSchema.parse(error.message));
    }
  }

  private tell(message: string): void {
    this.errorOutput.write(`${message}\n`);
  }
}
