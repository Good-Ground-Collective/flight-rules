import { type JiraConnection } from './jira-connection/jira-connection.schema.js';
/**
 * Confluence Cloud REST API v2 client, signed in the same way as Jira. {@link siteBaseUrl} is the
 * site's `/wiki` address whichever address requests go to, so that callers can assemble a page's
 * human URL from its relative `_links.webui`.
 */
export declare class ConfluenceClient {
    readonly siteBaseUrl: string;
    private readonly transport;
    private readonly baseUrl;
    private readonly legacyBaseUrl;
    private readonly approved;
    constructor(props: JiraConnection);
    request<T>(method: string, path: string, body?: unknown, params?: Record<string, string | number>): Promise<T>;
    /**
     * Uploads files as page attachments. v2 has no upload endpoint, so this targets the v1
     * `/rest/api` path, which demands the `X-Atlassian-Token: no-check` XSRF opt-out; `Content-Type`
     * is left unset so undici writes the multipart boundary itself.
     */
    upload<T>(path: string, files: File[]): Promise<T>;
    private throwApiError;
}
