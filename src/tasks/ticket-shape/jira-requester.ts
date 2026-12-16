/** The part of a Jira connection the mapping field check needs: a read of one REST path. */
export interface JiraRequester {
  request(
    method: string,
    path: string,
    body?: unknown,
    params?: Record<string, string | number>,
    signal?: AbortSignal,
  ): Promise<unknown>;
}
