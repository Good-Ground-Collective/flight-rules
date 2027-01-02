import { AbortableTimeLimit } from "../../shared/time-limit/abortable-time-limit.js";
import {
  HttpSignInServicePropsSchema,
  RenewedLoginSchema,
  RetryAfterSecondsSchema,
  type HttpSignInServiceProps,
} from "./http-sign-in-service.schema.js";
import { UntrustedSignInServiceError } from "./renewal-errors.js";
import type { RenewalAnswer, SignInService } from "./sign-in-service.js";

const requestTimeoutMs = 8000;

/**
 * Renews a login with `POST <address>/refresh`. A redirect is not followed, so the login goes
 * nowhere but the address.
 */
export class HttpSignInService implements SignInService {
  private readonly address: string;

  constructor(props: HttpSignInServiceProps) {
    const parsed = HttpSignInServicePropsSchema.safeParse(props);
    if (!parsed.success) throw new UntrustedSignInServiceError();
    this.address = parsed.data.address;
  }

  async renew(request: { login: string; verifier: string }): Promise<RenewalAnswer> {
    const limit = new AbortableTimeLimit({
      timeoutMs: requestTimeoutMs,
      expiryMessage: "the sign-in service did not answer in time",
    });

    try {
      return await limit.run((signal) => this.ask(request, signal));
    } catch {
      return this.retryLater(null);
    }
  }

  private async ask(request: { login: string; verifier: string }, signal: AbortSignal): Promise<RenewalAnswer> {
    const response = await fetch(`${this.address}/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login: request.login, verifier: request.verifier }),
      redirect: "error",
      signal,
    });
    if (response.status === 200) return { outcome: "renewed", ...RenewedLoginSchema.parse(await response.json()) };

    await response.body?.cancel();
    if (response.status === 401) return { outcome: "ended" };
    return this.retryLater(response.status === 429 ? response.headers.get("Retry-After") : null);
  }

  private retryLater(retryAfter: string | null): RenewalAnswer {
    return { outcome: "retry-later", afterSeconds: RetryAfterSecondsSchema.parse(retryAfter) };
  }
}
