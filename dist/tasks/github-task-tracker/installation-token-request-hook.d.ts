import type { z } from "zod";
import { InstallationTokenRequestHookPropsSchema } from "./installation-token-request-hook-props.schema.js";
import type { TokenizedRequestOptions } from "./tokenized-request-options.js";
export type InstallationTokenRequestHookProps = z.input<typeof InstallationTokenRequestHookPropsSchema>;
/**
 * Signs each tracker request with the acting app's installation token, asking
 * for the token only when a request is made. A 401 drops the cached token and
 * the request is repeated once with a fresh one. The header is written onto
 * the options object the HTTP client passed in, because the client ignores a
 * copy handed on to the next request step.
 */
export declare class InstallationTokenRequestHook {
    private readonly token;
    private readonly evictToken;
    constructor(props: InstallationTokenRequestHookProps);
    send<Options extends TokenizedRequestOptions, Response>(request: (options: Options) => Response | Promise<Response>, options: Options): Promise<Response>;
    private sign;
    private isUnauthorized;
}
