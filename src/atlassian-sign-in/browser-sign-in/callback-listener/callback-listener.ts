import type { CallbackAnswer } from "./callback-answer.schema.js";

/** Waits for the one answer to a sign-in, from the browser or pasted by the person. */
export interface CallbackListener {
  /** Starts listening and says on which port. */
  listen(port?: number): Promise<number>;
  /** The first accepted answer. Never settles when none is accepted. */
  answer(): Promise<CallbackAnswer>;
  /** Takes an address as the answer; false when it is not this sign-in's, or one was already taken. */
  offer(address: string): boolean;
  /** Stops listening and accepting, once any answer page has reached the browser. */
  close(): Promise<void>;
}
