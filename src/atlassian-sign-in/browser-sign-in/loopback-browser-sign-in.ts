import { createHash, randomBytes } from "node:crypto";
import { FileJiraLoginStore } from "../jira-login/file-jira-login-store.js";
import type { JiraLoginStore } from "../jira-login/jira-login-store.js";
import type { JiraLogin } from "../jira-login/jira-login.schema.js";
import { FileLoginLock } from "../login-lock/file-login-lock.js";
import type { LoginLock } from "../login-lock/login-lock.js";
import { LostLoginLockError } from "./browser-sign-in-errors.js";
import type { BrowserSignIn, SignInApproval, SignInRequest } from "./browser-sign-in.js";
import { LoopbackCallbackListener } from "./callback-listener/loopback-callback-listener.js";
import { LoopbackBrowserSignInPropsSchema, type LoopbackBrowserSignInProps } from "./loopback-browser-sign-in.schema.js";
import { LoopbackSignInAttempt } from "./loopback-sign-in-attempt.js";
import type { SignInAttempt } from "./sign-in-attempt.js";
import { HttpSignInService } from "./sign-in-service/http-sign-in-service.js";
import type { SignInService } from "./sign-in-service/sign-in-service.js";
import { AtlassianSiteDirectory } from "./site-directory/atlassian-site-directory.js";
import type { SiteDirectory } from "./site-directory/site-directory.js";

/**
 * Sends the browser to the sign-in service and waits on the loopback address for it to come back
 * with a ticket. The ticket works only with a verifier that never leaves this computer until the
 * two are redeemed together.
 */
export class LoopbackBrowserSignIn implements BrowserSignIn {
  private readonly serviceUrl: string;
  private readonly waitMs: number;
  private readonly lockWaitMs: number;
  private readonly store: JiraLoginStore;
  private readonly lock: LoginLock;
  private readonly service: SignInService;
  private readonly sites: SiteDirectory;

  constructor(props: LoopbackBrowserSignInProps) {
    const parsed = LoopbackBrowserSignInPropsSchema.parse(props);
    this.serviceUrl = parsed.serviceUrl.replace(/\/+$/, "");
    this.waitMs = parsed.waitMs;
    this.lockWaitMs = parsed.lockWaitMs;
    this.store = new FileJiraLoginStore(parsed);
    this.lock = new FileLoginLock({ loginPath: this.store.path() });
    this.service = new HttpSignInService({ serviceUrl: this.serviceUrl, timeoutMs: parsed.requestTimeoutMs });
    this.sites = new AtlassianSiteDirectory({ sitesUrl: parsed.sitesUrl, timeoutMs: parsed.requestTimeoutMs });
  }

  async start(request: SignInRequest = {}): Promise<SignInAttempt> {
    await this.store.read();

    const verifier = randomBytes(32).toString("base64url");
    const state = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");

    const listener = new LoopbackCallbackListener({ state });
    const port = await listener.listen(request.port);
    const query = new URLSearchParams({ port: String(port), challenge, state });

    return new LoopbackSignInAttempt({
      address: `${this.serviceUrl}/start?${query.toString()}`,
      listener,
      waitMs: this.waitMs,
      redeem: (ticket, signal) => this.redeem(ticket, verifier, signal),
    });
  }

  async save(approval: SignInApproval, cloudId: string): Promise<JiraLogin> {
    const chosenFirst = approval.sites.toSorted(
      (left, right) => Number(right.cloudId === cloudId) - Number(left.cloudId === cloudId),
    );

    return this.lock.exclusive({
      waitMs: this.lockWaitMs,
      action: async (lock) => {
        if (!lock.stillHeld()) throw new LostLoginLockError();
        return this.store.replace({ ...approval, sites: chosenFirst });
      },
    });
  }

  private async redeem(ticket: string, verifier: string, signal: AbortSignal): Promise<SignInApproval> {
    const tokens = await this.service.redeem({ ticket, verifier, signal });
    const sites = await this.sites.jiraSites({ accessToken: tokens.accessToken.value, signal });
    const now = new Date().toISOString();

    return { ...tokens, service: this.serviceUrl, verifier, sites, signedInAt: now, renewedAt: now };
  }
}
