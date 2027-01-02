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
export declare class TokenRequestHook {
    private readonly token;
    private readonly evictToken;
    constructor(props: TokenRequestHookProps);
    send<Options extends TokenizedRequestOptions, Response>(request: (options: Options) => Response | Promise<Response>, options: Options): Promise<Response>;
    private sign;
    private isUnauthorized;
}
