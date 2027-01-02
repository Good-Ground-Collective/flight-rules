import { type AtlassianSiteDirectoryProps } from "./atlassian-site-directory.schema.js";
import type { ApprovedSite, SiteDirectory, SiteQuery } from "./site-directory.js";
/** Reads Atlassian's list of the resources a token reaches. */
export declare class AtlassianSiteDirectory implements SiteDirectory {
    private readonly address;
    private readonly request;
    constructor(props: AtlassianSiteDirectoryProps);
    jiraSites({ accessToken, signal }: SiteQuery): Promise<ApprovedSite[]>;
}
