export interface JsonRequestMessage {
    address: string;
    method: "GET" | "POST";
    headers: Record<string, string>;
    body?: string;
    /** Ends the request early. */
    signal: AbortSignal;
}
export interface JsonReply {
    status: number;
    /** The `Retry-After` header, when there is one. */
    retryAfter: string | undefined;
    /** What a 200 answer holds; `undefined` for any other status, and for one that is not JSON. */
    body: unknown;
}
/** One request that carries secrets, answered in JSON. */
export interface JsonRequest {
    send(message: JsonRequestMessage): Promise<JsonReply>;
}
