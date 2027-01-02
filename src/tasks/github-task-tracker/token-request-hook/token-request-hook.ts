import type { z } from "zod";
import { TokenRequestHookPropsSchema } from "./token-request-hook-props.schema.js";
import type { TokenizedRequestOptions } from "./tokenized-request-options.js";

export type TokenRequestHookProps = z.input<typeof TokenRequestHookPropsSchema>;

/**
 * Signs each tracker request with a token that can change between requests,
 * asking for it only when a request is made. A 401 drops the token, where the
 * caller gave a way to, and the request is repeated once. The header is written
 * onto the options object the HTTP client passed in, because the client ignores
 * a copy handed on to the next request step.
 */
export class TokenRequestHook {
  private readonly token: () => Promise<string>;
  private readonly evictToken: (() => void) | undefined;

  constructor(props: TokenRequestHookProps) {
    const parsed = TokenRequestHookPropsSchema.parse(props);
    this.token = parsed.token;
    this.evictToken = parsed.evictToken;
  }

  async send<Options extends TokenizedRequestOptions, Response>(
    request: (options: Options) => Response | Promise<Response>,
    options: Options,
  ): Promise<Response> {
    try {
      await this.sign(options);
      return await request(options);
    } catch (error) {
      if (!this.isUnauthorized(error)) throw error;

      this.evictToken?.();
      await this.sign(options);
      return await request(options);
    }
  }

  private async sign(options: TokenizedRequestOptions): Promise<void> {
    const token = await this.token();
    options.headers = { ...options.headers, authorization: `token ${token}` };
  }

  private isUnauthorized(error: unknown): boolean {
    return typeof error === "object" && error !== null && "status" in error && error.status === 401;
  }
}
