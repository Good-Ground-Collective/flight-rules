/** The part of a Jira connection that field lookups and create-metadata reads need: a read of one REST path. */
export interface JiraRequester {
  request(
    method: string,
    path: string,
    body?: unknown,
    params?: Record<string, string | number>,
    signal?: AbortSignal,
  ): Promise<unknown>;
}
