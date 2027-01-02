import {
  AtlassianUnavailableForSignInError,
  MalformedSignInAnswerError,
  SignInAnswerRefusedError,
  SignInRateLimitedError,
  UnexpectedSignInStatusError,
} from "../browser-sign-in-errors.js";
import type { JsonRequest } from "../json-request/json-request.js";
import { TimedJsonRequest } from "../json-request/timed-json-request.js";
import { HttpSignInServicePropsSchema, RetryAfterSecondsSchema, type HttpSignInServiceProps } from "./http-sign-in-service.schema.js";
import type { SignInService, TicketRedemption } from "./sign-in-service.js";
import { SignInTokensSchema, type SignInTokens } from "./sign-in-tokens.schema.js";

const party = "the sign-in service";

/** Redeems a ticket at the service's `/token` route. */
export class HttpSignInService implements SignInService {
  private readonly address: string;
  private readonly request: JsonRequest;

  constructor(props: HttpSignInServiceProps) {
    const parsed = HttpSignInServicePropsSchema.parse(props);
    this.address = `${parsed.serviceUrl}/token`;
    this.request = new TimedJsonRequest({ party, timeoutMs: parsed.timeoutMs });
  }

  async redeem({ ticket, verifier, signal }: TicketRedemption): Promise<SignInTokens> {
    const reply = await this.request.send({
      address: this.address,
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ ticket, verifier }),
      signal,
    });
    if (reply.status === 400) throw new SignInAnswerRefusedError();
    if (reply.status === 429) {
      throw new SignInRateLimitedError({ retryAfterSeconds: RetryAfterSecondsSchema.safeParse(reply.retryAfter).data });
    }
    if (reply.status === 502) throw new AtlassianUnavailableForSignInError();
    if (reply.status !== 200) throw new UnexpectedSignInStatusError({ party, status: reply.status });

    const tokens = SignInTokensSchema.safeParse(reply.body);
    if (!tokens.success) throw new MalformedSignInAnswerError({ party });
    return tokens.data;
  }
}
