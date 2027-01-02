import type { ReadinessCheck } from "../readiness.schema.js";
import { type JiraTokenFileCheckProps } from "./jira-token-file-check.schema.js";
import type { JiraTokenFileCheck } from "./jira-token-file-check.js";
/** Advisory, because whoever supplies the token owns the file. */
export declare class NodeJiraTokenFileCheck implements JiraTokenFileCheck {
    private readonly source;
    private readonly diagnostics;
    constructor(props: JiraTokenFileCheckProps);
    inspect(): Promise<ReadinessCheck>;
}
