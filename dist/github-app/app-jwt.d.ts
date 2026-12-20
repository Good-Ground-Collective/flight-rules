/** Signs the short-lived RS256 JWT that proves we are the GitHub App. */
export declare class RsaAppJwt {
    sign(appId: number, pem: string): string;
    private encode;
}
