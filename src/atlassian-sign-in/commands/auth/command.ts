import { Argument, Command } from "commander";
import { ConfigSchema } from "../../../shared/config.js";
import { EnvLoader } from "../../../shared/env.js";
import { jiraConnectionSource } from "../../../tasks/jira-task-tracker/jira-connection/jira-connection-source.js";
import { DesktopBrowserOpener } from "../../browser-opener/desktop-browser-opener.js";
import { LoopbackBrowserSignIn } from "../../browser-sign-in/loopback-browser-sign-in.js";
import { InvalidSignInPortError } from "./auth-errors.js";
import { AuthCommandPropsSchema, LoginOptionsSchema, type AuthCommandProps } from "./command.schema.js";
import type { JiraLoginConversation } from "./jira-login-conversation/jira-login-conversation.js";
import { TerminalJiraLoginConversation } from "./jira-login-conversation/terminal-jira-login-conversation.js";
import { ReadlineTerminalPrompt } from "./terminal-prompt/readline-terminal-prompt.js";

/**
 * `auth login jira` signs the person in through their browser and saves the login for this computer
 * account. It is a command only, never an operation: approving a sign-in takes a person.
 */
export function createAuthCommand(props: AuthCommandProps): Command {
  const parsed = AuthCommandPropsSchema.parse(props);
  const command = new Command("auth").description("sign in to a tracker on this computer").exitOverride();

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
      const configuredHost = env.jiraHost ?? (ConfigSchema.shape.jiraHost.safeParse(parsed.configuredValues()["jiraHost"]).data || undefined);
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
        configuredHost,
        tokenVariable: jiraConnectionSource.resolve({}, env).signIn?.variable,
      });
      const { site, port, browser } = choices.data;
      await conversation.run({ site, port, openBrowser: browser });
    });

  return command;
}
