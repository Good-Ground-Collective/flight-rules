import { z } from "zod";
import type { TokenizedRequestOptions } from "./tokenized-request-options.js";
declare const InstallationTokenRequestHookPropsSchema: z.ZodObject<{
    token: z.ZodCustom<() => Promise<string>, () => Promise<string>>;
    evictToken: z.ZodOptional<z.ZodCustom<() => void, () => void>>;
}, z.core.$strip>;
export type InstallationTokenRequestHookProps = z.input<typeof InstallationTokenRequestHookPropsSchema>;
/**
 * Signs each tracker request with the acting app's installation token, asking
 * for the token only when a request is made. A 401 drops the cached token and
 * the request is repeated once with a fresh one.
 */
export declare class InstallationTokenRequestHook {
    private readonly token;
    private readonly evictToken;
    constructor(props: InstallationTokenRequestHookProps);
    send<Options extends TokenizedRequestOptions, Response>(request: (options: Options) => Response | Promise<Response>, options: Options): Promise<Response>;
    private signed;
    private isUnauthorized;
}
export {};
