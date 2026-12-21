import { z } from "zod";
import type { TokenizedRequestOptions } from "./tokenized-request-options.js";

const InstallationTokenRequestHookPropsSchema = z.object({
  token: z.custom<() => Promise<string>>((value) => typeof value === "function"),
  evictToken: z.custom<() => void>((value) => typeof value === "function").optional(),
});
export type InstallationTokenRequestHookProps = z.input<typeof InstallationTokenRequestHookPropsSchema>;

/**
 * Signs each tracker request with the acting app's installation token, asking
 * for the token only when a request is made. A 401 drops the cached token and
 * the request is repeated once with a fresh one. The header is written onto
 * the options object the HTTP client passed in, because the client ignores a
 * copy handed on to the next request step.
 */
export class InstallationTokenRequestHook {
  private readonly token: () => Promise<string>;
  private readonly evictToken: (() => void) | undefined;

  constructor(props: InstallationTokenRequestHookProps) {
    const parsed = InstallationTokenRequestHookPropsSchema.parse(props);
    this.token = parsed.token;
    this.evictToken = parsed.evictToken;
  }

  async send<Options extends TokenizedRequestOptions, Response>(
    request: (options: Options) => Response | Promise<Response>,
    options: Options,
  ): Promise<Response> {
    try {
      return await request(await this.signed(options));
    } catch (error) {
      if (!this.isUnauthorized(error)) throw error;
      this.evictToken?.();
      return request(await this.signed(options));
    }
  }

  private async signed<Options extends TokenizedRequestOptions>(options: Options): Promise<Options> {
    const token = await this.token();
    options.headers = { ...options.headers, authorization: `token ${token}` };
    return options;
  }

  private isUnauthorized(error: unknown): boolean {
    return typeof error === "object" && error !== null && "status" in error && error.status === 401;
  }
}
