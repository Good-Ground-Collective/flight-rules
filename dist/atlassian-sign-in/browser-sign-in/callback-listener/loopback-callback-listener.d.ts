import { type CallbackAnswer } from "./callback-answer.schema.js";
import type { CallbackListener } from "./callback-listener.js";
import { type LoopbackCallbackListenerProps } from "./loopback-callback-listener.schema.js";
/** An HTTP server on 127.0.0.1 that answers only `GET /callback` carrying the sign-in's state. */
export declare class LoopbackCallbackListener implements CallbackListener {
    private readonly state;
    private readonly accepted;
    private readonly server;
    private taken;
    private pageSent;
    constructor(props: LoopbackCallbackListenerProps);
    listen(port?: number): Promise<number>;
    answer(): Promise<CallbackAnswer>;
    offer(address: string): boolean;
    close(): Promise<void>;
    private respond;
    private ownAnswer;
}
