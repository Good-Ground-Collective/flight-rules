import type { ReadinessCheck } from "../readiness.schema.js";
import { type JiraCloudIdCheckProps } from "./jira-cloud-id-check.schema.js";
import type { JiraCloudIdCheck } from "./jira-cloud-id-check.js";
/** Advisory, and asked without a credential, since a site tells anyone its cloud id. */
export declare class NodeJiraCloudIdCheck implements JiraCloudIdCheck {
    private readonly host;
    private readonly cloudId;
    private readonly timeoutMs;
    constructor(props: JiraCloudIdCheckProps);
    inspect(): Promise<ReadinessCheck | undefined>;
    private siteCloudId;
}
