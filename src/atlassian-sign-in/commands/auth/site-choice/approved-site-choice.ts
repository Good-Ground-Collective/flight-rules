import { SignInCancelledError } from "../../../browser-sign-in/browser-sign-in-errors.js";
import type { ApprovedSite } from "../../../browser-sign-in/site-directory/site-directory.js";
import { JiraHostSchema } from "../../../../tasks/jira-task-tracker/jira-host.js";
import { UnapprovedSiteError, UndecidedSiteError } from "../auth-errors.js";
import type { TerminalPrompt } from "../terminal-prompt/terminal-prompt.js";
import { ApprovedSiteChoicePropsSchema, type ApprovedSiteChoiceProps } from "./approved-site-choice.schema.js";
import type { SiteChoice } from "./site-choice.js";

/**
 * The site named with `--site`, else the configured host when it was approved, else the only site,
 * else the one the person picks. Hosts are compared without regard to case.
 */
export class ApprovedSiteChoice implements SiteChoice {
  private readonly requested: string | undefined;
  private readonly configuredHost: string | undefined;
  private readonly prompt: TerminalPrompt | undefined;
  private readonly errorOutput: NodeJS.WritableStream;

  constructor(props: ApprovedSiteChoiceProps) {
    const parsed = ApprovedSiteChoicePropsSchema.parse(props);
    this.requested = parsed.requested;
    this.configuredHost = parsed.configuredHost;
    this.prompt = parsed.prompt;
    this.errorOutput = parsed.errorOutput;
  }

  async choose(sites: ApprovedSite[]): Promise<ApprovedSite> {
    const approved = sites.map((site) => site.host);
    const configured = this.siteAt(sites, this.configuredHost);
    if (this.configuredHost !== undefined && configured === undefined) {
      this.errorOutput.write(
        `The configured Jira host ${this.configuredHost} (JIRA_HOST or jiraHost) was not approved, so commands here will not work with this login.\n`,
      );
    }

    if (this.requested !== undefined) {
      const requested = this.siteAt(sites, this.requested);
      if (requested === undefined) throw new UnapprovedSiteError({ site: this.requested, approved });
      return requested;
    }
    if (configured !== undefined) return configured;

    const [first, ...others] = sites;
    if (first !== undefined && others.length === 0) return first;

    if (this.prompt === undefined) throw new UndecidedSiteError({ approved });
    return this.askFor(sites, this.prompt);
  }

  private async askFor(sites: ApprovedSite[], prompt: TerminalPrompt): Promise<ApprovedSite> {
    const list = sites.map((site, index) => `  ${index + 1}. ${site.host}`).join("\n");
    this.errorOutput.write(`Several sites were approved:\n${list}\n`);

    for (;;) {
      const answer = await prompt.ask("Which site? Enter its number or host: ");
      if (answer === undefined) throw new SignInCancelledError();

      const chosen = sites[Number(answer.trim()) - 1] ?? this.siteAt(sites, answer);
      if (chosen !== undefined) return chosen;
    }
  }

  private siteAt(sites: ApprovedSite[], host: string | undefined): ApprovedSite | undefined {
    if (host === undefined) return undefined;

    const wanted = JiraHostSchema.parse(host).toLowerCase();
    return sites.find((site) => site.host.toLowerCase() === wanted);
  }
}
