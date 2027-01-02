/** Request options whose authorization header a token replaces. */
export interface TokenizedRequestOptions {
    headers?: Record<string, unknown> | undefined;
}
