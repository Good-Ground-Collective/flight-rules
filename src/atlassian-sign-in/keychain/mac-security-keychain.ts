import { spawn } from "node:child_process";
import { AbortableTimeLimit } from "../../shared/time-limit/abortable-time-limit.js";
import type { TimeLimit } from "../../shared/time-limit/time-limit.js";
import { LoginIdSchema, VerifierSchema } from "../jira-login/login-secrets.schema.js";
import { SystemErrorCodeSchema } from "../system-error-code.schema.js";
import { KeychainEntrySchema, keychainEntryPrefix } from "./keychain-entry.schema.js";
import {
  DamagedKeychainEntryError,
  InvalidKeychainValueError,
  KeychainCommandError,
  KeychainLockedError,
  KeychainNotSavedError,
  KeychainRefusedError,
  KeychainTimeoutError,
} from "./keychain-errors.js";
import { keychainServiceName, type Keychain } from "./keychain.js";
import { MacSecurityKeychainPropsSchema, type MacSecurityKeychainProps } from "./mac-security-keychain.schema.js";

const notFoundStatus = 44;
const lockedStatus = 36;
const refusedStatus = 51;
const outputLimit = 1024;

interface SecurityAnswer {
  status: number | null;
  stdout: string;
}

/**
 * The macOS keychain, through `/usr/bin/security`. A secret is only ever written to the tool's
 * standard input: arguments can be read by other programs.
 */
export class MacSecurityKeychain implements Keychain {
  private readonly env: Record<string, string | undefined>;
  private readonly securityPath: string;
  private readonly timeoutMs: number;
  private readonly limit: TimeLimit;

  constructor(props: MacSecurityKeychainProps) {
    const parsed = MacSecurityKeychainPropsSchema.parse({ ...props, env: { ...props.env } });
    this.env = parsed.env;
    this.securityPath = parsed.securityPath;
    this.timeoutMs = parsed.timeoutMs;
    this.limit = new AbortableTimeLimit({
      timeoutMs: parsed.timeoutMs,
      expiryMessage: "the keychain did not answer in time",
    });
  }

  async read(id: string): Promise<string | undefined> {
    const entry = this.entryArguments(id);
    return this.within((signal) => this.find(entry, signal));
  }

  async save(id: string, verifier: string): Promise<void> {
    const entry = this.entryArguments(id);
    if (!VerifierSchema.safeParse(verifier).success) throw new InvalidKeychainValueError({ value: "verifier" });
    const line = `add-generic-password -U ${entry.join(" ")} -w ${keychainEntryPrefix}${verifier}\n`;

    await this.within(async (signal) => {
      const added = await this.security(["-i"], signal, line);
      if (added.status === lockedStatus || added.status === refusedStatus) throw this.statusError(added.status);
      if ((await this.find(entry, signal)) !== verifier) throw new KeychainNotSavedError();
    });
  }

  async delete(id: string): Promise<void> {
    const entry = this.entryArguments(id);

    await this.within(async (signal) => {
      const { status } = await this.security(["delete-generic-password", ...entry], signal);
      if (status !== 0 && status !== notFoundStatus) throw this.statusError(status);
    });
  }

  /** Which entry a call is about. Nothing is run for an id that could add to the command. */
  private entryArguments(id: string): string[] {
    if (!LoginIdSchema.safeParse(id).success) throw new InvalidKeychainValueError({ value: "id" });
    return ["-s", keychainServiceName, "-a", id];
  }

  private async find(entry: string[], signal: AbortSignal): Promise<string | undefined> {
    const { status, stdout } = await this.security(["find-generic-password", ...entry, "-w"], signal);
    if (status === notFoundStatus) return undefined;
    if (status !== 0) throw this.statusError(status);

    const value = KeychainEntrySchema.safeParse(stdout);
    if (!value.success) throw new DamagedKeychainEntryError();
    return value.data;
  }

  private statusError(status: number | null): Error {
    if (status === lockedStatus) return new KeychainLockedError();
    if (status === refusedStatus) return new KeychainRefusedError();
    return new KeychainCommandError({ failure: status === null ? "was stopped" : `ended with status ${status}` });
  }

  /** One time limit for all the calls an operation makes. */
  private async within<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    try {
      return await this.limit.run(operation);
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new KeychainTimeoutError({ timeoutMs: this.timeoutMs });
      }
      throw error;
    }
  }

  /**
   * Runs the tool once. An aborted signal kills it and lets go of its pipes, which something it
   * started may still hold open, so that neither keeps this process alive. What it writes to
   * standard error is not collected.
   */
  private security(args: string[], signal: AbortSignal, input = ""): Promise<SecurityAnswer> {
    signal.throwIfAborted();

    return new Promise((resolve, reject) => {
      const child = spawn(this.securityPath, args, { env: this.env, stdio: ["pipe", "pipe", "ignore"] });
      const abandon = (): void => {
        child.kill("SIGKILL");
        child.stdin.destroy();
        child.stdout.destroy();
        child.unref();
      };
      let stdout = "";

      signal.addEventListener("abort", abandon, { once: true });
      child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
        stdout = (stdout + chunk).slice(0, outputLimit);
      });
      child.on("error", (error) => {
        const code = SystemErrorCodeSchema.parse(error);
        reject(new KeychainCommandError({ failure: `could not be run (${code})` }));
      });
      child.on("close", (status) => {
        signal.removeEventListener("abort", abandon);
        resolve({ status, stdout });
      });
      child.stdin.on("error", () => {});
      child.stdin.end(input);
    });
  }
}
