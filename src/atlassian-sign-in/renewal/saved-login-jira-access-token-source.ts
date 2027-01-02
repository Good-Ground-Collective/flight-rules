import type { JiraLoginStore } from "../jira-login/jira-login-store.js";
import { UnsavedJiraLoginError } from "../jira-login/jira-login-errors.js";
import type { JiraLogin } from "../jira-login/jira-login.schema.js";
import { FileLoginLock } from "../login-lock/file-login-lock.js";
import type { HeldLoginLock } from "../login-lock/login-lock.js";
import { HttpSignInService } from "./http-sign-in-service.js";
import { loginRenewals } from "./in-process-login-renewals.js";
import {
  ChangedJiraLoginError,
  EndedJiraLoginError,
  NoSavedJiraLoginError,
  UnavailableJiraSignInServiceError,
} from "./renewal-errors.js";
import type { RenewingJiraAccessTokenSource } from "./renewing-jira-access-token-source.js";
import {
  SavedLoginJiraAccessTokenSourcePropsSchema,
  type SavedLoginJiraAccessTokenSourceProps,
} from "./saved-login-jira-access-token-source.schema.js";
import type { RenewalAnswer } from "./sign-in-service.js";

const renewWithinMs = 10 * 60_000;

const lockWaitMs = 25_000;

/** The renewal each login file has underway, shared by every source in this process. */
const renewalsByFile = new Map<string, Promise<string>>();

/**
 * Gives the saved login's access token, renewing the login when it is about to expire. One process
 * at a time renews, under the login lock, and saves the new login before letting go of it. Nothing
 * is held in memory between calls, because another process may have renewed or signed out.
 */
export class SavedLoginJiraAccessTokenSource implements RenewingJiraAccessTokenSource {
  private readonly store: JiraLoginStore;

  constructor(props: SavedLoginJiraAccessTokenSourceProps) {
    this.store = SavedLoginJiraAccessTokenSourcePropsSchema.parse(props).store;
  }

  async accessToken(refused?: string): Promise<string> {
    const ready = this.tokenWithoutRenewal(await this.savedLogin(), refused);
    if (ready !== undefined) return ready;

    const path = this.store.path();
    const underway = renewalsByFile.get(path);
    if (underway !== undefined) {
      const token = await underway;
      return token === refused ? this.accessToken(refused) : token;
    }

    const renewal = this.renew(refused).finally(() => renewalsByFile.delete(path));
    renewalsByFile.set(path, renewal);
    return renewal;
  }

  private async savedLogin(): Promise<JiraLogin> {
    const login = await this.store.read();
    if (login === undefined) throw new NoSavedJiraLoginError();
    return login;
  }

  private stillWorks(login: JiraLogin, refused: string | undefined): boolean {
    return login.accessToken.value !== refused && Date.parse(login.accessToken.expiresAt) > Date.now();
  }

  /**
   * The token to give without asking the service, or `undefined` when the login is to be renewed.
   * Throws when no renewal may be asked for and there is no token to give: the login has ended, or
   * the wait after an unanswered renewal is not over.
   */
  private tokenWithoutRenewal(login: JiraLogin, refused: string | undefined): string | undefined {
    const { value, expiresAt } = login.accessToken;
    if (value !== refused && Date.parse(expiresAt) - Date.now() > renewWithinMs) return value;

    const unusable = this.unusableLoginError(login);
    if (unusable === undefined) return undefined;
    if (unusable instanceof UnavailableJiraSignInServiceError && this.stillWorks(login, refused)) return value;
    throw unusable;
  }

  /** Why no renewal may be asked for: the login has ended, or the wait after an unanswered renewal is not over. */
  private unusableLoginError(login: JiraLogin): EndedJiraLoginError | UnavailableJiraSignInServiceError | undefined {
    if (login.refusedAt !== undefined) return new EndedJiraLoginError();
    if (login.retryAt === undefined || Date.parse(login.retryAt) <= Date.now()) return undefined;
    return new UnavailableJiraSignInServiceError();
  }

  /** A renewal that fails for any reason but an ended login leaves a token that still works in use. */
  private async renew(refused: string | undefined): Promise<string> {
    const lock = new FileLoginLock({ loginPath: this.store.path() });

    try {
      return await lock.exclusive({
        waitMs: lockWaitMs,
        action: (held) => loginRenewals.track(this.renewHeld(refused, held)),
        whileBusy: () => this.workingToken(refused),
      });
    } catch (error) {
      if (error instanceof EndedJiraLoginError) throw error;
      const token = await this.workingToken(refused);
      if (token === undefined) throw error;
      return token;
    }
  }

  private async workingToken(refused: string | undefined): Promise<string | undefined> {
    const login = await this.savedLogin();
    return this.stillWorks(login, refused) ? login.accessToken.value : undefined;
  }

  private async renewHeld(refused: string | undefined, lock: HeldLoginLock): Promise<string> {
    const login = await this.savedLogin();
    const ready = this.tokenWithoutRenewal(login, refused);
    if (ready !== undefined) return ready;

    const service = new HttpSignInService({ address: login.service });
    const answer = await service.renew({ login: login.login, verifier: await this.store.verifier(login) });

    const current = await this.savedLogin();
    if (current.id !== login.id || current.generation !== login.generation) {
      if (this.stillWorks(current, refused)) return current.accessToken.value;
      throw this.unusableLoginError(current) ?? new ChangedJiraLoginError();
    }

    if (answer.outcome === "renewed") return this.saveRenewal(current, answer, lock);

    await this.saveFailure(current, answer, lock);
    if (answer.outcome === "ended") throw new EndedJiraLoginError();
    throw new UnavailableJiraSignInServiceError();
  }

  /**
   * The service keeps accepting the previous login for 10 minutes after renewing it, so a renewal
   * whose answer is lost or not saved can be asked for again within that time.
   */
  private async saveRenewal(
    login: JiraLogin,
    answer: Extract<RenewalAnswer, { outcome: "renewed" }>,
    lock: HeldLoginLock,
  ): Promise<string> {
    const renewed: JiraLogin = {
      ...login,
      refusedAt: undefined,
      retryAt: undefined,
      generation: login.generation + 1,
      login: answer.login,
      accessToken: { value: answer.accessToken, expiresAt: answer.expiresAt, scope: answer.scope },
      renewedAt: new Date().toISOString(),
    };

    if (!lock.stillHeld()) {
      throw new UnsavedJiraLoginError({ path: this.store.path(), reason: "another process took over its renewal" });
    }
    await this.store.update(renewed);
    return answer.accessToken;
  }

  /** A failure to save is dropped: at worst the service is asked again, and what it answered is what matters. */
  private async saveFailure(
    login: JiraLogin,
    answer: Exclude<RenewalAnswer, { outcome: "renewed" }>,
    lock: HeldLoginLock,
  ): Promise<void> {
    const change =
      answer.outcome === "ended"
        ? { refusedAt: new Date().toISOString() }
        : { retryAt: new Date(Date.now() + answer.afterSeconds * 1000).toISOString() };
    if (!lock.stillHeld()) return;

    try {
      await this.store.update({ ...login, ...change });
    } catch {
      return;
    }
  }
}
