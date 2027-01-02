import { type JiraConnection } from "./jira-connection.schema.js";
export type AtlassianProduct = "jira" | "confluence";
export type AtlassianRequest = Omit<RequestInit, "headers"> & {
    headers?: Record<string, string>;
};
export interface AtlassianTransport {
    /** The address a product's REST paths hang off: the site itself, or Atlassian's gateway under OAuth. */
    apiBase(product: AtlassianProduct): string;
    /** Sends a signed request, retrying when rate limited or when the access token has been renewed. */
    send(url: string, request: AtlassianRequest): Promise<Response>;
}
export declare class SigningAtlassianTransport implements AtlassianTransport {
    private readonly connection;
    constructor(props: JiraConnection);
    apiBase(product: AtlassianProduct): string;
    send(url: string, request: AtlassianRequest): Promise<Response>;
    private sendSigned;
    /** What follows the scheme in the Authorization header. */
    private authorizationCredentials;
    private backOff;
}
