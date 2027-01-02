import type { BrowserOpener } from "../../../browser-opener/browser-opener.js";
import type { BrowserSignIn, SignInApproval } from "../../../browser-sign-in/browser-sign-in.js";
import type { SignInAttempt } from "../../../browser-sign-in/sign-in-attempt.js";
import type { ApprovedSite } from "../../../browser-sign-in/site-directory/site-directory.js";
import type { JiraLogin } from "../../../jira-login/jira-login.schema.js";
import { ApprovedSiteChoice } from "../site-choice/approved-site-choice.js";
import type { SiteChoice } from "../site-choice/site-choice.js";
import type { TerminalPrompt } from "../terminal-prompt/terminal-prompt.js";
import type { JiraLoginChoices, JiraLoginConversation } from "./jira-login-conversation.js";
import {
  TerminalJiraLoginConversationPropsSchema,
  type TerminalJiraLoginConversationProps,
} from "./terminal-jira-login-conversation.schema.js";

/** Holds the sign-in in a terminal: prompts and progress on stderr, the one result line on stdout. */
export class TerminalJiraLoginConversation implements JiraLoginConversation {
  private readonly signIn: BrowserSignIn;
  private readonly opener: BrowserOpener;
  private readonly prompt: TerminalPrompt | undefined;
  private readonly output: NodeJS.WritableStream;
  private readonly errorOutput: NodeJS.WritableStream;
  private readonly configuredHost: string | undefined;
  private readonly tokenVariable: string | undefined;

  constructor(props: TerminalJiraLoginConversationProps) {
    const parsed = TerminalJiraLoginConversationPropsSchema.parse(props);
    this.signIn = parsed.signIn;
    this.opener = parsed.opener;
    this.prompt = parsed.prompt;
    this.output = parsed.output;
    this.errorOutput = parsed.errorOutput;
    this.configuredHost = parsed.configuredHost;
    this.tokenVariable = parsed.tokenVariable;
  }

  async run(choices: JiraLoginChoices): Promise<void> {
    if (this.tokenVariable !== undefined) {
      this.tell(`${this.tokenVariable} is set, so it will be used instead of this login. Unset it to use the login.`);
    }

    const attempt = await this.signIn.start({ port: choices.port });
    this.tell(`Approve the sign-in at:\n${attempt.address}`);
    const opened = choices.openBrowser && this.opener.open(attempt.address);

    const approval = await this.awaitApproval(attempt, opened);
    const site = await this.chooseSite(approval, choices.site);
    const saved = await this.signIn.save(approval, site.cloudId);

    this.report(saved, site);
  }

  private async awaitApproval(attempt: SignInAttempt, opened: boolean): Promise<SignInApproval> {
    this.tell(
      opened
        ? "Opening the browser; if nothing appears, open that address yourself. Waiting for you to approve the sign-in."
        : "Nothing was opened here: open that address yourself.",
    );
    if (this.prompt === undefined) {
      if (!opened) {
        this.tell(
          "The browser has to be on this computer. Run this command in a terminal to be able to paste the address the browser ends on.",
        );
      }
      return attempt.approval;
    }

    this.tell(
      "If the browser ends on a page at http://127.0.0.1 that does not load, paste that page's address here and press Enter. It is not shown as you paste it.",
    );
    const reading = this.prompt.readHiddenLines({
      onLine: (line) => this.paste(attempt, line),
      onInterrupt: () => attempt.cancel(),
    });

    try {
      return await attempt.approval;
    } finally {
      reading.close();
    }
  }

  private paste(attempt: SignInAttempt, line: string): void {
    if (line.trim() === "") return;

    const taken = attempt.paste(line);
    this.tell(taken ? "Got the address." : "That address was not used: it is not the answer this sign-in is waiting for.");
  }

  private async chooseSite(approval: SignInApproval, requested: string | undefined): Promise<ApprovedSite> {
    const choice: SiteChoice = new ApprovedSiteChoice({
      requested,
      configuredHost: this.configuredHost,
      prompt: this.prompt,
      errorOutput: this.errorOutput,
    });
    return choice.choose(approval.sites);
  }

  private report(saved: JiraLogin, site: ApprovedSite): void {
    if (this.configuredHost === undefined) {
      this.tell(`No jiraHost is configured. To use this site: flight-rules config set jiraHost ${site.host}`);
    }

    const products = site.confluence ? `Jira and Confluence on ${site.host}` : `Jira on ${site.host}; Confluence was not approved for it`;
    const secret = saved.verifier.keptIn === "keychain" ? "in the keychain" : "in the login file, which only you can read";
    this.output.write(`Signed in for ${products}. The login's secret is kept ${secret}.\n`);
  }

  private tell(message: string): void {
    this.errorOutput.write(`${message}\n`);
  }
}
