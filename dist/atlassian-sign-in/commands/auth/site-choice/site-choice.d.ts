import type { ApprovedSite } from "../../../browser-sign-in/site-directory/site-directory.js";
/** Settles which of the approved sites a sign-in is about. */
export interface SiteChoice {
    choose(sites: ApprovedSite[]): Promise<ApprovedSite>;
}
