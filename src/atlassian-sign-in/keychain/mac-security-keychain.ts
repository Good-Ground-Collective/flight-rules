import { KeychainEntrySchema } from "./keychain-entry.schema.js";
import {
  DamagedKeychainEntryError,
  KeychainCommandError,
  KeychainLockedError,
  KeychainNotSavedError,
  KeychainRefusedError,
} from "./keychain-errors.js";
import type { KeychainTool, KeychainToolCall } from "./keychain-tool/keychain-tool.js";
import { ProcessKeychainTool } from "./keychain-tool/process-keychain-tool.js";
import { keychainValues } from "./keychain-values.js";
import { keychainServiceName, type Keychain } from "./keychain.js";
import { MacSecurityKeychainPropsSchema, type MacSecurityKeychainProps } from "./mac-security-keychain.schema.js";

const notFoundStatus = 44;
const lockedStatus = 36;
const refusedStatus = 51;

/**
 * The macOS keychain, through `/usr/bin/security`. A secret is only ever written to the tool's
 * standard input: arguments can be read by other programs. What the tool writes to standard error
 * is not collected.
 */
export class MacSecurityKeychain implements Keychain {
  private readonly tool: KeychainTool;

  constructor(props: MacSecurityKeychainProps) {
    const parsed = MacSecurityKeychainPropsSchema.parse({ ...props, env: { ...props.env } });
    this.tool = new ProcessKeychainTool({
      env: parsed.env,
      path: parsed.securityPath,
      name: "the security tool",
      timeoutMs: parsed.timeoutMs,
      stderr: "ignored",
    });
  }

  async read(id: string): Promise<string | undefined> {
    const entry = this.entryArguments(id);
    return this.tool.within((call) => this.find(entry, call));
  }

  async save(id: string, verifier: string): Promise<void> {
    const entry = this.entryArguments(id);
    const line = `add-generic-password -U ${entry.join(" ")} -w ${keychainValues.entry(verifier)}\n`;

    await this.tool.within(async (call) => {
      const added = await call(["-i"], line);
      if (added.status === lockedStatus || added.status === refusedStatus) throw this.statusError(added.status);
      if ((await this.find(entry, call)) !== verifier) throw new KeychainNotSavedError();
    });
  }

  async delete(id: string): Promise<void> {
    const entry = this.entryArguments(id);

    await this.tool.within(async (call) => {
      const { status } = await call(["delete-generic-password", ...entry]);
      if (status !== 0 && status !== notFoundStatus) throw this.statusError(status);
    });
  }

  /** Which entry a call is about. */
  private entryArguments(id: string): string[] {
    return ["-s", keychainServiceName, "-a", keychainValues.account(id)];
  }

  private async find(entry: string[], call: KeychainToolCall): Promise<string | undefined> {
    const { status, stdout } = await call(["find-generic-password", ...entry, "-w"]);
    if (status === notFoundStatus) return undefined;
    if (status !== 0) throw this.statusError(status);

    const value = KeychainEntrySchema.safeParse(stdout);
    if (!value.success) throw new DamagedKeychainEntryError();
    return value.data;
  }

  private statusError(status: number | null): Error {
    if (status === lockedStatus) return new KeychainLockedError();
    if (status === refusedStatus) return new KeychainRefusedError();
    return new KeychainCommandError({ tool: "the security tool", status });
  }
}
