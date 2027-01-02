import { KeychainEntrySchema } from "./keychain-entry.schema.js";
import {
  DamagedKeychainEntryError,
  KeychainCommandError,
  KeychainLockedError,
  KeychainNotSavedError,
} from "./keychain-errors.js";
import type { KeychainTool, KeychainToolAnswer, KeychainToolCall } from "./keychain-tool/keychain-tool.js";
import { ProcessKeychainTool } from "./keychain-tool/process-keychain-tool.js";
import { keychainValues } from "./keychain-values.js";
import { keychainServiceName, type Keychain } from "./keychain.js";
import { SecretToolKeychainPropsSchema, type SecretToolKeychainProps } from "./secret-tool-keychain.schema.js";

const label = "flight-rules Jira login";

/**
 * The keychain of a Linux desktop, such as GNOME Keyring, through `secret-tool`. A secret is only
 * ever written to the tool's standard input: arguments can be read by other programs.
 */
export class SecretToolKeychain implements Keychain {
  private readonly tool: KeychainTool;

  constructor(props: SecretToolKeychainProps) {
    const parsed = SecretToolKeychainPropsSchema.parse({ ...props, env: { ...props.env } });
    this.tool = new ProcessKeychainTool({
      env: parsed.env,
      path: parsed.secretToolPath,
      name: "secret-tool",
      timeoutMs: parsed.timeoutMs,
      stderr: "noted",
    });
  }

  async read(id: string): Promise<string | undefined> {
    const entry = this.attributes(id);
    return this.tool.within((call) => this.find(entry, call));
  }

  async save(id: string, verifier: string): Promise<void> {
    const entry = this.attributes(id);
    const value = keychainValues.entry(verifier);

    await this.tool.within(async (call) => {
      const { status } = await call(["store", `--label=${label}`, ...entry], value);
      if (status !== 0) throw new KeychainCommandError({ tool: "secret-tool", status });
      if ((await this.find(entry, call)) !== verifier) throw new KeychainNotSavedError();
    });
  }

  async delete(id: string): Promise<void> {
    const entry = this.attributes(id);

    await this.tool.within(async (call) => {
      const cleared = await call(["clear", ...entry]);
      if (cleared.status !== 0) await this.confirmMissing(cleared, entry, call);
    });
  }

  /** The attributes an entry is found by. */
  private attributes(id: string): string[] {
    return ["service", keychainServiceName, "account", keychainValues.account(id)];
  }

  private async find(entry: string[], call: KeychainToolCall): Promise<string | undefined> {
    const found = await call(["lookup", ...entry]);
    if (found.status !== 0) {
      await this.confirmMissing(found, entry, call);
      return undefined;
    }

    const value = KeychainEntrySchema.safeParse(found.stdout);
    if (!value.success) throw new DamagedKeychainEntryError();
    return value.data;
  }

  /**
   * Returns only when a failed `lookup` or `clear` means there is no entry. Both end silently with
   * status 1 for a missing entry and for a locked keychain. `search` writes to standard output only
   * for an entry that is there, and what it writes is not kept.
   */
  private async confirmMissing(failed: KeychainToolAnswer, entry: string[], call: KeychainToolCall): Promise<void> {
    if (failed.status !== 1 || failed.wroteToStderr) {
      throw new KeychainCommandError({ tool: "secret-tool", status: failed.status });
    }

    const search = await call(["search", ...entry]);
    if (search.status !== 0) throw new KeychainCommandError({ tool: "secret-tool", status: search.status });
    if (search.stdout !== "") throw new KeychainLockedError();
  }
}
