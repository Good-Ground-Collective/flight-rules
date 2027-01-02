import { AbortableTimeLimit } from "../../../shared/time-limit/abortable-time-limit.js";
import { SignInRequestTimedOutError, SignInUnreachableError, type SignInParty } from "../browser-sign-in-errors.js";
import type { JsonReply, JsonRequest, JsonRequestMessage } from "./json-request.js";
import { JsonBodySchema, TimedJsonRequestPropsSchema, type TimedJsonRequestProps } from "./timed-json-request.schema.js";

/**
 * Sends a request once, under a time limit. A redirect is refused, so that it cannot carry the
 * request's secrets elsewhere. No error carries the underlying failure, which may quote them.
 */
export class TimedJsonRequest implements JsonRequest {
  private readonly party: SignInParty;
  private readonly timeoutMs: number;

  constructor(props: TimedJsonRequestProps) {
    const parsed = TimedJsonRequestPropsSchema.parse(props);
    this.party = parsed.party;
    this.timeoutMs = parsed.timeoutMs;
  }

  async send(message: JsonRequestMessage): Promise<JsonReply> {
    const limit = new AbortableTimeLimit({ timeoutMs: this.timeoutMs, expiryMessage: "no answer in time" });

    try {
      return await limit.run((expired) => this.exchange(message, AbortSignal.any([expired, message.signal])));
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new SignInRequestTimedOutError({ party: this.party });
      }
      throw new SignInUnreachableError({ party: this.party });
    }
  }

  private async exchange(message: JsonRequestMessage, signal: AbortSignal): Promise<JsonReply> {
    const { address, method, headers, body } = message;
    const response = await fetch(address, {
      method,
      headers,
      ...(body === undefined ? {} : { body }),
      redirect: "error",
      signal,
    });
    const reply = { status: response.status, retryAfter: response.headers.get("retry-after") ?? undefined };

    if (response.status !== 200) {
      await response.body?.cancel();
      return { ...reply, body: undefined };
    }
    return { ...reply, body: JsonBodySchema.parse(await response.text()) };
  }
}
