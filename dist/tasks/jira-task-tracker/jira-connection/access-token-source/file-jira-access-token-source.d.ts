import { type FileJiraAccessTokenSourceProps } from "./file-jira-access-token-source.schema.js";
import type { JiraAccessTokenSource } from "./jira-access-token-source.js";
/** Gives the OAuth token from a {@link TokenFile}, as the file holds it at the time of each use. */
export declare class FileJiraAccessTokenSource implements JiraAccessTokenSource {
    private readonly tokenFile;
    constructor(props: FileJiraAccessTokenSourceProps);
    accessToken(): Promise<string>;
    verifyTokenFileMode(): Promise<void>;
}
