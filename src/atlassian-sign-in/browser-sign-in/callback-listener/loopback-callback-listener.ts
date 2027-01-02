import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { z } from "zod";
import { SystemErrorCodeSchema } from "../../system-error-code.schema.js";
import { SignInListenerError, SignInPortTakenError } from "../browser-sign-in-errors.js";
import { CallbackAnswerSchema, type CallbackAnswer } from "./callback-answer.schema.js";
import type { CallbackListener } from "./callback-listener.js";
import { LoopbackCallbackListenerPropsSchema, type LoopbackCallbackListenerProps } from "./loopback-callback-listener.schema.js";

const answerPage = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>flight-rules sign-in</title></head>
<body><p>flight-rules has the answer. The sign-in finishes in the terminal where you started it; look there for the result. You can close this tab.</p></body>
</html>
`;

const answerHeaders = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  connection: "close",
};

const ListeningAddressSchema = z.object({ port: z.int() });

/** An HTTP server on 127.0.0.1 that answers only `GET /callback` carrying the sign-in's state. */
export class LoopbackCallbackListener implements CallbackListener {
  private readonly state: string;
  private readonly accepted = Promise.withResolvers<CallbackAnswer>();
  private readonly server: Server;
  private taken = false;
  private pageSent: Promise<void> = Promise.resolve();

  constructor(props: LoopbackCallbackListenerProps) {
    this.state = LoopbackCallbackListenerPropsSchema.parse(props).state;
    this.server = createServer((request, response) => this.respond(request, response));
  }

  async listen(port?: number): Promise<number> {
    await new Promise<void>((resolve, reject) => {
      this.server.once("error", (error) => {
        const code = SystemErrorCodeSchema.parse(error);
        if (code === "EADDRINUSE" && port !== undefined) reject(new SignInPortTakenError({ port }));
        else reject(new SignInListenerError({ code }));
      });
      this.server.listen(port ?? 0, "127.0.0.1", resolve);
    });

    return ListeningAddressSchema.parse(this.server.address()).port;
  }

  answer(): Promise<CallbackAnswer> {
    return this.accepted.promise;
  }

  offer(address: string): boolean {
    const answer = this.ownAnswer(address);
    if (answer === undefined || this.taken) return false;

    this.taken = true;
    this.accepted.resolve(answer);
    return true;
  }

  async close(): Promise<void> {
    this.taken = true;
    await this.pageSent;

    this.server.close();
    this.server.closeAllConnections();
  }

  private respond(request: IncomingMessage, response: ServerResponse): void {
    const address = request.url ?? "";
    if (request.method !== "GET" || this.ownAnswer(address) === undefined) {
      response.writeHead(404, { "cache-control": "no-store", connection: "close" }).end();
      return;
    }

    this.pageSent = new Promise((resolve) => response.once("close", () => resolve()));
    response.writeHead(200, answerHeaders).end(answerPage);
    this.offer(address);
  }

  private ownAnswer(address: string): CallbackAnswer | undefined {
    const read = CallbackAnswerSchema.safeParse(address);
    return read.success && read.data.state === this.state ? read.data.answer : undefined;
  }
}
