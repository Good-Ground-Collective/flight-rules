import type { JsonReply, JsonRequest, JsonRequestMessage } from "./json-request.js";
import { type TimedJsonRequestProps } from "./timed-json-request.schema.js";
/**
 * Sends a request once, under a time limit. A redirect is refused, so that it cannot carry the
 * request's secrets elsewhere. No error carries the underlying failure, which may quote them.
 */
export declare class TimedJsonRequest implements JsonRequest {
    private readonly party;
    private readonly timeoutMs;
    constructor(props: TimedJsonRequestProps);
    send(message: JsonRequestMessage): Promise<JsonReply>;
    private exchange;
}
