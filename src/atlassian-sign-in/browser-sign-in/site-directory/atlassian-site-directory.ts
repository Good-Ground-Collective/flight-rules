import { MalformedSignInAnswerError, NoJiraSiteError, UnexpectedSignInStatusError } from "../browser-sign-in-errors.js";
import type { JsonRequest } from "../json-request/json-request.js";
import { TimedJsonRequest } from "../json-request/timed-json-request.js";
import {
  AccessibleResourcesSchema,
  AtlassianSiteDirectoryPropsSchema,
  type AtlassianSiteDirectoryProps,
} from "./atlassian-site-directory.schema.js";
import type { ApprovedSite, SiteDirectory, SiteQuery } from "./site-directory.js";

const party = "Atlassian";

/** Reads Atlassian's list of the resources a token reaches. */
export class AtlassianSiteDirectory implements SiteDirectory {
  private readonly address: string;
  private readonly request: JsonRequest;

  constructor(props: AtlassianSiteDirectoryProps) {
    const parsed = AtlassianSiteDirectoryPropsSchema.parse(props);
    this.address = parsed.sitesUrl;
    this.request = new TimedJsonRequest({ party, timeoutMs: parsed.timeoutMs });
  }

  async jiraSites({ accessToken, signal }: SiteQuery): Promise<ApprovedSite[]> {
    const reply = await this.request.send({
      address: this.address,
      method: "GET",
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      signal,
    });
    if (reply.status !== 200) throw new UnexpectedSignInStatusError({ party, status: reply.status });

    const sites = AccessibleResourcesSchema.safeParse(reply.body);
    if (!sites.success) throw new MalformedSignInAnswerError({ party });
    if (sites.data.length === 0) throw new NoJiraSiteError();
    return sites.data;
  }
}
