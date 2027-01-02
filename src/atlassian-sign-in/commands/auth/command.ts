import { Argument, Command } from "commander";
import { ConfigSchema } from "../../../shared/config.js";
import { EnvLoader, type Env } from "../../../shared/env.js";
import { jiraConnectionSource } from "../../../tasks/jira-task-tracker/jira-connection/jira-connection-source.js";
import { DesktopBrowserOpener } from "../../browser-opener/desktop-browser-opener.js";
import { LoopbackBrowserSignIn } from "../../browser-sign-in/loopback-browser-sign-in.js";
import { FileJiraLoginStore } from "../../jira-login/file-jira-login-store.js";
import { InvalidSignInPortError } from "./auth-errors.js";
import { AuthCommandPropsSchema, LoginOptionsSchema, type AuthCommandProps } from "./command.schema.js";
import type { JiraLoginConversation } from "./jira-login-conversation/jira-login-conversation.js";
import { TerminalJiraLoginConversation } from "./jira-login-conversation/terminal-jira-login-conversation.js";
import type { JiraLoginStatus } from "./jira-login-status/jira-login-status.js";
import { TerminalJiraLoginStatus } from "./jira-login-status/terminal-jira-login-status.js";
import type { JiraSignOut } from "./jira-sign-out/jira-sign-out.js";
import { TerminalJiraSignOut } from "./jira-sign-out/terminal-jira-sign-out.js";
import { ReadlineTerminalPrompt } from "./terminal-prompt/readline-terminal-prompt.js";

/**
 * `auth login jira` signs the person in through their browser and saves the login for this computer
 * account, `auth status` shows that login and `auth logout` removes it. They are commands only,
 * never operations: approving a sign-in takes a person.
 */
export function createAuthCommand(props: AuthCommandProps): Command {
  const parsed = AuthCommandPropsSchema.parse(props);
  const command = new Command("auth").description("sign in to and out of a tracker on this computer").exitOverride();

  const configuredHost = (env: Env): string | undefined =>
    env.jiraHost ?? (ConfigSchema.shape.jiraHost.safeParse(parsed.configuredValues()["jiraHost"]).data || undefined);
  const tokenVariable = (env: Env): string | undefined => {
    const { signIn } = jiraConnectionSource.resolve({}, env);
    return signIn !== undefined && "variable" in signIn ? signIn.variable : undefined;
  };

  command
    .command("login")
    .description("sign in through the browser and save the login")
    .addArgument(new Argument("<tracker>", "the tracker to sign in to").choices(["jira"]))
    .option("--site <host>", "the site to use when several are approved")
    .option("--port <port>", "the port on this computer the browser comes back to (default: any free one)")
    .option("--no-browser", "print the address without opening it")
    .exitOverride()
    .action(async (_tracker: string, options: unknown) => {
      const choices = LoginOptionsSchema.safeParse(options);
      if (!choices.success) throw new InvalidSignInPortError();

      const env = new EnvLoader().load(parsed.env);
      const prompt =
        parsed.input.isTTY === true
          ? new ReadlineTerminalPrompt({ input: parsed.input, output: parsed.errorOutput })
          : undefined;

      const conversation: JiraLoginConversation = new TerminalJiraLoginConversation({
        signIn: new LoopbackBrowserSignIn(parsed),
        opener: new DesktopBrowserOpener(parsed),
        prompt,
        output: parsed.output,
        errorOutput: parsed.errorOutput,
        configuredHost: configuredHost(env),
        tokenVariable: tokenVariable(env),
      });
      const { site, port, browser } = choices.data;
      await conversation.run({ site, port, openBrowser: browser });
    });

  command
    .command("status")
    .description("show who is signed in to Jira on this computer")
    .exitOverride()
    .action(async () => {
      const env = new EnvLoader().load(parsed.env);
      const status: JiraLoginStatus = new TerminalJiraLoginStatus({
        store: new FileJiraLoginStore(parsed),
        env,
        configuredHost: configuredHost(env),
        tokenVariable: tokenVariable(env),
        requestTimeoutMs: parsed.requestTimeoutMs,
        output: parsed.output,
        errorOutput: parsed.errorOutput,
      });
      await status.run();
    });

  command
    .command("logout")
    .description("sign out of Jira on this computer")
    .exitOverride()
    .action(async () => {
      const signOut: JiraSignOut = new TerminalJiraSignOut({
        store: new FileJiraLoginStore(parsed),
        lockWaitMs: parsed.lockWaitMs,
        output: parsed.output,
      });
      await signOut.run();
    });

  return command;
}
