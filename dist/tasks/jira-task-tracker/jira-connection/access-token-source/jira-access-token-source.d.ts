export interface JiraAccessTokenSource {
    accessToken(): Promise<string>;
}
