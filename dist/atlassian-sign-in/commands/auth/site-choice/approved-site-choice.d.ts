import type { ApprovedSite } from "../../../browser-sign-in/site-directory/site-directory.js";
import { type ApprovedSiteChoiceProps } from "./approved-site-choice.schema.js";
import type { SiteChoice } from "./site-choice.js";
/**
 * The site named with `--site`, else the configured host when it was approved, else the only site,
 * else the one the person picks. Hosts are compared without regard to case.
 */
export declare class ApprovedSiteChoice implements SiteChoice {
    private readonly requested;
    private readonly configuredHost;
    private readonly prompt;
    private readonly errorOutput;
    constructor(props: ApprovedSiteChoiceProps);
    choose(sites: ApprovedSite[]): Promise<ApprovedSite>;
    private askFor;
    private siteAt;
}
