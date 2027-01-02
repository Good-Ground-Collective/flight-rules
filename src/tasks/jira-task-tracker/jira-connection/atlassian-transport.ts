import { JiraAccessTokenSchema } from "./access-token-source/jira-access-token.schema.js";
import { UnusableJiraAccessTokenError } from "./jira-connection-errors.js";
import { JiraConnectionPropsSchema, type JiraConnection } from "./jira-connection.schema.js";

const maxRetries = 4;
const defaultRetryAfterSeconds = 2;
const maxBackoffMs = 30_000;
const gatewayUrl = "https://api.atlassian.com/ex";

export type AtlassianProduct = "jira" | "confluence";

export type AtlassianRequest = Omit<RequestInit, "headers"> & { headers?: Record<string, string> };

export interface AtlassianTransport {
  /** The address a product's REST paths hang off: the site itself, or Atlassian's gateway under OAuth. */
  apiBase(product: AtlassianProduct): string;
  /** Sends a signed request, retrying when rate limited or when the access token has been renewed. */
  send(url: string, request: AtlassianRequest): Promise<Response>;
}

export class SigningAtlassianTransport implements AtlassianTransport {
  private readonly connection: JiraConnection;

  constructor(props: JiraConnection) {
    this.connection = JiraConnectionPropsSchema.parse(props);
  }

  apiBase(product: AtlassianProduct): string {
    return "accessToken" in this.connection
      ? `${gatewayUrl}/${product}/${this.connection.cloudId}`
      : `https://${this.connection.host}`;
  }

  async send(url: string, request: AtlassianRequest): Promise<Response> {
    const credentials = await this.authorizationCredentials();
    return this.sendSigned(url, request, credentials, { rateLimitAttempt: 0, renewalTried: false });
  }

  /**
   * `Accept-Language` is sent empty so that Atlassian answers in the site's own language. It cannot be left out:
   * `fetch` then adds `*`, which Atlassian answers with Chinese for an account that has no language set.
   */
  private async sendSigned(
    url: string,
    request: AtlassianRequest,
    credentials: string,
    state: { rateLimitAttempt: number; renewalTried: boolean },
  ): Promise<Response> {
    const scheme = "accessToken" in this.connection ? "Bearer" : "Basic";
    const headers = { ...request.headers, "Accept-Language": "", Authorization: `${scheme} ${credentials}` };
    const res = await fetch(url, { ...request, headers });

    if (res.status === 401 && !state.renewalTried) {
      const renewed = await this.authorizationCredentials(credentials).catch(async (error: unknown) => {
        await res.body?.cancel();
        throw error;
      });
      if (renewed === credentials) return res;

      await res.body?.cancel();
      return this.sendSigned(url, request, renewed, { ...state, renewalTried: true });
    }

    if (res.status === 429 && state.rateLimitAttempt < maxRetries && request.signal === undefined) {
      await this.backOff(res);
      await res.body?.cancel();
      const current = await this.authorizationCredentials();
      return this.sendSigned(url, request, current, { ...state, rateLimitAttempt: state.rateLimitAttempt + 1 });
    }

    return res;
  }

  /** What follows the scheme in the Authorization header. */
  private async authorizationCredentials(refused?: string): Promise<string> {
    if (!("accessToken" in this.connection)) {
      return Buffer.from(`${this.connection.email}:${this.connection.token}`).toString("base64");
    }

    const token = JiraAccessTokenSchema.safeParse(await this.connection.accessToken(refused));
    if (!token.success) throw new UnusableJiraAccessTokenError();
    return token.data;
  }

  private async backOff(res: Response): Promise<void> {
    const retryAfterHeader = res.headers.get("Retry-After");
    const parsedRetryAfter = retryAfterHeader !== null ? Number(retryAfterHeader) : NaN;
    const retryAfterSeconds = Number.isFinite(parsedRetryAfter) ? parsedRetryAfter : defaultRetryAfterSeconds;
    const jitter = 0.7 + Math.random() * 0.6;
    const delayMs = Math.min(retryAfterSeconds * 1000 * jitter, maxBackoffMs);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}
