import { spawn } from "node:child_process";
import { AbortableTimeLimit } from "../../../shared/time-limit/abortable-time-limit.js";
import type { TimeLimit } from "../../../shared/time-limit/time-limit.js";
import { SystemErrorCodeSchema } from "../../system-error-code.schema.js";
import { KeychainCommandError, KeychainTimeoutError } from "../keychain-errors.js";
import type { KeychainTool, KeychainToolAnswer, KeychainToolCall, KeychainToolName } from "./keychain-tool.js";
import { ProcessKeychainToolPropsSchema, type ProcessKeychainToolProps } from "./process-keychain-tool.schema.js";

const outputLimit = 1024;

/** Runs a keychain's command-line tool as a process of its own, without a shell. */
export class ProcessKeychainTool implements KeychainTool {
  private readonly env: Record<string, string | undefined>;
  private readonly path: string;
  private readonly name: KeychainToolName;
  private readonly timeoutMs: number;
  private readonly stderr: "ignored" | "noted";
  private readonly limit: TimeLimit;

  constructor(props: ProcessKeychainToolProps) {
    const parsed = ProcessKeychainToolPropsSchema.parse(props);
    this.env = parsed.env;
    this.path = parsed.path;
    this.name = parsed.name;
    this.timeoutMs = parsed.timeoutMs;
    this.stderr = parsed.stderr;
    this.limit = new AbortableTimeLimit({
      timeoutMs: parsed.timeoutMs,
      expiryMessage: "the keychain did not answer in time",
    });
  }

  async within<T>(operation: (call: KeychainToolCall) => Promise<T>): Promise<T> {
    try {
      return await this.limit.run((signal) => operation((args, input) => this.run(args, signal, input)));
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new KeychainTimeoutError({ timeoutMs: this.timeoutMs });
      }
      throw error;
    }
  }

  /**
   * Runs the tool once. An aborted signal kills it and lets go of its pipes, which something it
   * started may still hold open, so that neither keeps this process alive.
   */
  private run(args: string[], signal: AbortSignal, input = ""): Promise<KeychainToolAnswer> {
    signal.throwIfAborted();

    return new Promise((resolve, reject) => {
      const errorPipe = this.stderr === "noted" ? "pipe" : "ignore";
      const child = spawn(this.path, args, { env: this.env, stdio: ["pipe", "pipe", errorPipe] });
      const abandon = (): void => {
        child.kill("SIGKILL");
        child.stdin?.destroy();
        child.stdout?.destroy();
        child.stderr?.destroy();
        child.unref();
      };
      let stdout = "";
      let wroteToStderr = false;

      signal.addEventListener("abort", abandon, { once: true });
      child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
        stdout = (stdout + chunk).slice(0, outputLimit);
      });
      child.stderr?.on("data", () => {
        wroteToStderr = true;
      });
      child.on("error", (error) => {
        const code = SystemErrorCodeSchema.parse(error);
        reject(new KeychainCommandError({ tool: this.name, code }));
      });
      child.on("close", (status) => {
        signal.removeEventListener("abort", abandon);
        resolve({ status, stdout, wroteToStderr });
      });
      child.stdin?.on("error", () => {});
      child.stdin?.end(input);
    });
  }
}
