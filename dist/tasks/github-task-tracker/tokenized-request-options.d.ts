/** Request options whose authorization header the installation token replaces. */
export interface TokenizedRequestOptions {
    headers?: Record<string, unknown> | undefined;
}
