import { type JiraConnection } from './jira-connection/jira-connection.schema.js';
/**
 * Confluence Cloud REST API v2 client, on the site's `/wiki` host. It signs with
 * an API token's Basic auth only. {@link siteBaseUrl} is exposed so callers can assemble a
 * page's human URL from its relative `_links.webui`.
 *
 * An OAuth connection is refused: every request fails before anything is sent.
 */
export declare class ConfluenceClient {
    readonly siteBaseUrl: string;
    private readonly baseUrl;
    private readonly legacyBaseUrl;
    private readonly authHeader;
    constructor(props: JiraConnection);
    request<T>(method: string, path: string, body?: unknown, params?: Record<string, string | number>): Promise<T>;
    /**
     * Uploads files as page attachments. v2 has no upload endpoint, so this targets the v1
     * `/rest/api` path, which demands the `X-Atlassian-Token: no-check` XSRF opt-out; `Content-Type`
     * is left unset so undici writes the multipart boundary itself.
     */
    upload<T>(path: string, files: File[]): Promise<T>;
    private authorization;
    private fetchWithRetry;
    private throwApiError;
}
