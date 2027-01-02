import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ExecFileFn } from "../pr/pull-request-host/exec-file.js";
import { GhCommandFailure } from "../pr/pull-request-host/gh-command-failure.js";
import { EnvLoader } from "../shared/env.js";
import { RedactedProbeDiagnostics } from "../tasks/readiness/probe-diagnostics.js";
import { GhCliGitHubLoginPropsSchema, type GhCliGitHubLoginProps } from "./gh-cli-github-login-props.schema.js";
import { GhTokenOutputSchema } from "./gh-token-output.schema.js";
import { GitHubLoginUnavailableError, type GhLoginRefusingSetting } from "./github-login-unavailable-error.js";
import type { GitHubLogin } from "./github-login.js";

/**
 * Asks the `gh` CLI for the token of its github.com login. The host is always
 * named, so a GitHub Enterprise token is never handed out. The token is held
 * until dropped, and requests made while `gh` is running share that run. `gh`
 * is given no time limit: stopping it while it renews a token can lose the
 * stored login.
 *
 * A set `GH_TOKEN`, even a placeholder, means the environment has already
 * decided what `gh` may use, so the login behind it is left alone.
 */
export class GhCliGitHubLogin implements GitHubLogin {
  private readonly env: Record<string, string | undefined>;
  private readonly execFile: ExecFileFn;
  private readonly secrets = new Set<string>();
  private held: string | undefined;
  private pending: Promise<string> | undefined;

  constructor(props: GhCliGitHubLoginProps) {
    const parsed = GhCliGitHubLoginPropsSchema.parse({
      ...props,
      env: { ...props.env },
    });
    const env = props.env;
    const cwd = parsed.cwd ?? process.cwd();
    const promisified = promisify(execFile);
    this.env = env;
    this.execFile =
      parsed.execFileFn ??
      ((file, args) => {
        const childEnv: NodeJS.ProcessEnv = { ...env, GH_PROMPT_DISABLED: "1" };
        delete childEnv["GH_TOKEN"];
        delete childEnv["GITHUB_TOKEN"];
        return promisified(file, [...args], { cwd, env: childEnv });
      });
  }

  async token(): Promise<string> {
    const refusal = this.refusal();
    if (refusal !== undefined) {
      const reason = `the gh login was not used because ${refusal.because}`;
      throw new GitHubLoginUnavailableError({ reason, refusedBy: refusal.setting });
    }
    if (this.held !== undefined) return this.held;

    this.pending ??= this.askGh().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  dropToken(): void {
    this.held = undefined;
  }

  seenSecrets(): string[] {
    return [...this.secrets];
  }

  private refusal(): { setting: GhLoginRefusingSetting; because: string } | undefined {
    const env = new EnvLoader().load(this.env);
    if (env.ghToken !== undefined) return { setting: "GH_TOKEN", because: "GH_TOKEN is set" };
    if (env.githubToken?.trim() === "") return { setting: "GITHUB_TOKEN", because: "GITHUB_TOKEN is set but blank" };
    if (env.ghLoginSetting === "off") {
      return { setting: "FLIGHT_RULES_GH_LOGIN", because: "FLIGHT_RULES_GH_LOGIN is off" };
    }
    return undefined;
  }

  private async askGh(): Promise<string> {
    let stdout: string;
    try {
      ({ stdout } = await this.execFile("gh", ["auth", "token", "--hostname", "github.com"]));
    } catch (error) {
      throw new GitHubLoginUnavailableError({ reason: this.failureReason(error) });
    }

    this.remember(stdout);
    const token = GhTokenOutputSchema.safeParse(stdout);
    if (!token.success) throw new GitHubLoginUnavailableError({ reason: '"gh auth token" did not print a single token' });
    this.held = token.data;
    return token.data;
  }

  /** Each run of characters counts on its own, because any one of them may be a token repeated elsewhere. */
  private remember(stdout: string): void {
    for (const run of stdout.split(/\s+/)) {
      if (run !== "") this.secrets.add(run);
    }
  }

  /** The original error is left behind because it carries stdout, which may hold a token. */
  private failureReason(error: unknown): string {
    const failure = new GhCommandFailure({ error });
    this.remember(failure.stdout ?? "");

    const diagnostics = new RedactedProbeDiagnostics({ env: this.env, secrets: this.seenSecrets() });
    const stderr = diagnostics.redact(failure.stderr?.trim() ?? "");
    return `"gh auth token" failed with status ${failure.status ?? "unknown"}${stderr === "" ? "" : `: ${stderr}`}`;
  }
}
