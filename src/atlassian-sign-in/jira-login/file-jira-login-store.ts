import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { AbortableTimeLimit } from "../../shared/time-limit/abortable-time-limit.js";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
import { mailboxFiles } from "../../session-mailbox/mailbox-files/mailbox-files.js";
import { keychainServiceName, type Keychain } from "../keychain/keychain.js";
import { MacSecurityKeychain } from "../keychain/mac-security-keychain.js";
import { SystemErrorCodeSchema } from "../system-error-code.schema.js";
import { FileJiraLoginStorePropsSchema, type FileJiraLoginStoreProps } from "./file-jira-login-store.schema.js";
import {
  DamagedJiraLoginError,
  MissingJiraVerifierError,
  NoKeychainForJiraLoginError,
  UnreadableJiraLoginError,
  UnremovedJiraKeychainEntryError,
  UnremovedJiraLoginError,
  UnsavedJiraLoginError,
} from "./jira-login-errors.js";
import type { JiraLoginStore } from "./jira-login-store.js";
import {
  JiraLoginFileSchema,
  JiraLoginSchema,
  NewJiraLoginSchema,
  type JiraLogin,
  type NewJiraLogin,
} from "./jira-login.schema.js";

const unfit = "it does not fit the login file's format";

/** How long after a sign-in began its failure is reported at the latest, however the keychain behaves. */
const failedSignInDeadlineMs = 2750;

/**
 * Keeps the login in `auth/jira.json` under the flight-rules home, readable by its owner only and
 * replaced whole. On macOS the verifier is kept in the keychain, so the file alone cannot renew
 * the login; elsewhere it is in the file.
 */
export class FileJiraLoginStore implements JiraLoginStore {
  private readonly file: string;
  private readonly keychain: Keychain | undefined;

  constructor(props: FileJiraLoginStoreProps) {
    const parsed = FileJiraLoginStorePropsSchema.parse({ ...props, env: { ...props.env } });
    const home = parsed.home === undefined ? {} : { home: parsed.home };
    const security = parsed.securityPath === undefined ? {} : { securityPath: parsed.securityPath };

    this.file = new FlightRulesHome({ env: parsed.env, ...home }).path("auth", "jira.json");
    this.keychain =
      parsed.platform === "darwin" ? new MacSecurityKeychain({ env: parsed.env, ...security }) : undefined;
  }

  path(): string {
    return this.file;
  }

  async read(): Promise<JiraLogin | undefined> {
    return this.readSync();
  }

  readSync(): JiraLogin | undefined {
    let text: string | undefined;
    try {
      text = mailboxFiles.read(this.file);
    } catch (error) {
      throw new UnreadableJiraLoginError({ path: this.file, code: SystemErrorCodeSchema.parse(error) });
    }
    if (text === undefined) return undefined;

    const login = JiraLoginFileSchema.safeParse(text);
    if (!login.success) throw new DamagedJiraLoginError({ path: this.file });
    return login.data;
  }

  async verifier(login: JiraLogin): Promise<string> {
    if (login.verifier.keptIn === "file") return login.verifier.value;
    if (this.keychain === undefined) throw new NoKeychainForJiraLoginError({ path: this.file });

    const verifier = await this.keychain.read(login.id);
    if (verifier === undefined) throw new MissingJiraVerifierError({ path: this.file });
    return verifier;
  }

  async replace(login: NewJiraLogin): Promise<JiraLogin> {
    const startedAt = performance.now();
    const checked = NewJiraLoginSchema.safeParse(login);
    if (!checked.success) throw new UnsavedJiraLoginError({ path: this.file, reason: unfit });
    const previous = await this.read();
    const { verifier, ...details } = checked.data;
    const id = randomUUID();

    const saved: JiraLogin = {
      ...details,
      version: 1,
      id,
      generation: 1,
      verifier: this.keychain === undefined ? { keptIn: "file", value: verifier } : { keptIn: "keychain" },
    };

    try {
      await this.keychain?.save(id, verifier);
      this.write(saved);
    } catch (error) {
      await this.discardEntryWithin(id, failedSignInDeadlineMs - (performance.now() - startedAt));
      throw error;
    }

    if (previous?.verifier.keptIn === "keychain") await this.discardEntry(previous.id);
    return saved;
  }

  async update(login: JiraLogin): Promise<void> {
    const checked = JiraLoginSchema.safeParse(login);
    if (!checked.success) throw new UnsavedJiraLoginError({ path: this.file, reason: unfit });

    const saved = await this.read();
    if (saved === undefined) throw new UnsavedJiraLoginError({ path: this.file, reason: "nobody is signed in" });
    if (saved.id !== checked.data.id) {
      throw new UnsavedJiraLoginError({ path: this.file, reason: "another sign-in has replaced it" });
    }
    if (saved.verifier.keptIn !== checked.data.verifier.keptIn) {
      throw new UnsavedJiraLoginError({ path: this.file, reason: "it would move the verifier to another place" });
    }

    this.write(checked.data);
  }

  async remove(): Promise<void> {
    const login = await this.read();

    try {
      mailboxFiles.removeUnfinishedWrites(dirname(this.file));
      if (login !== undefined) mailboxFiles.remove(this.file);
    } catch (error) {
      throw new UnremovedJiraLoginError({ path: this.file, code: SystemErrorCodeSchema.parse(error) });
    }

    if (login?.verifier.keptIn === "keychain") await this.removeEntry(login.id);
  }

  private async removeEntry(id: string): Promise<void> {
    const entry = { service: keychainServiceName, account: id };
    if (this.keychain === undefined) {
      throw new UnremovedJiraKeychainEntryError({ ...entry, reason: "This system has no keychain." });
    }

    try {
      await this.keychain.delete(id);
    } catch (error) {
      throw new UnremovedJiraKeychainEntryError({ ...entry, reason: error instanceof Error ? error.message : String(error) });
    }
  }

  private write(login: JiraLogin): void {
    try {
      mailboxFiles.write(this.file, `${JSON.stringify(login, null, 2)}\n`);
    } catch (error) {
      throw new UnsavedJiraLoginError({ path: this.file, reason: SystemErrorCodeSchema.parse(error) });
    }
  }

  /**
   * Waits for an entry to be discarded only as long as there is time left. A deletion that takes
   * longer goes on by itself, under the keychain's own time limit.
   */
  private async discardEntryWithin(id: string, leftMs: number): Promise<void> {
    const limit = new AbortableTimeLimit({
      timeoutMs: Math.max(1, Math.floor(leftMs)),
      expiryMessage: "the keychain entry was not discarded in time",
    });

    try {
      await limit.run(() => this.discardEntry(id));
    } catch {
      return;
    }
  }

  /** Tidies away an entry no login uses. A failure is dropped: it would hide how the save itself went. */
  private async discardEntry(id: string): Promise<void> {
    try {
      await this.keychain?.delete(id);
    } catch {
      return;
    }
  }
}
