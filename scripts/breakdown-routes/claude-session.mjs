import { spawn } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { initProblems } from "./init-check.mjs";
import { pluginServerTools } from "./plugin-tools.mjs";

/** Claude stops only after the answer that passes this, so a session costs at most 2 dollars. */
const claudeBudgetUsd = 1.8;

const allowedTools = ["Bash", "Read", "Write", "Edit", "Glob", "Grep", "Agent", "Task", "Skill", "ToolSearch", pluginServerTools];

const disallowedTools = ["WebFetch", "WebSearch", "RemoteTrigger", "CronCreate", "Workflow"];

const settings = {
  disableAllHooks: true,
  autoMemoryEnabled: false,
  enabledPlugins: {},
  permissions: { allow: allowedTools },
};

const claudeArguments = ({ route, model, plugin, settingsFile }) => [
  "--print",
  "--plugin-dir", plugin,
  "--setting-sources", "",
  "--settings", settingsFile,
  "--permission-mode", "dontAsk",
  "--model", model,
  "--max-budget-usd", String(claudeBudgetUsd),
  "--output-format", "stream-json",
  "--verbose",
  "--no-session-persistence",
  "--disallowedTools", ...disallowedTools, ...(route === "commands" ? [pluginServerTools] : []),
];

/** The process groups of the sessions that are running, so an interrupted script can stop them. */
export const runningSessions = new Set();

export const stopSession = (pid) => {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
};

/**
 * Starts Claude inside `session`'s sandbox and writes its stream to `output`.
 * Once the init event is read, the session is killed if it started wrong, or
 * if `stopAtStart` asks for no more than the start.
 */
export function runClaude({ session, claude, route, model, prompt, output, timeoutMs, stopAtStart = false }) {
  const settingsFile = join(session.folder.root, "settings.json");
  writeFileSync(settingsFile, JSON.stringify(settings));
  writeFileSync(output, "");

  const [program, args] = session.sandboxed(claude, claudeArguments({ route, model, plugin: session.folder.plugin, settingsFile }));
  const child = spawn(program, args, { cwd: session.folder.repository, env: session.environment(), detached: true, stdio: "pipe" });
  runningSessions.add(child.pid);

  return new Promise((resolve, reject) => {
    const outcome = { init: null, problems: [], timedOut: false, transcript: "" };
    let unread = "";

    const readLine = (line) => {
      if (outcome.init !== null || !line.includes('"subtype":"init"')) return;
      const event = JSON.parse(line);
      if (event.type !== "system") return;

      outcome.init = event;
      outcome.problems = initProblems(route, event);
      if (stopAtStart || outcome.problems.length > 0) stopSession(child.pid);
    };

    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      appendFileSync(output, chunk);
      outcome.transcript += chunk;
      const lines = `${unread}${chunk}`.split("\n");
      unread = lines.pop();
      lines.forEach(readLine);
    });
    child.stderr.on("data", (chunk) => appendFileSync(`${output}.stderr`, chunk));
    child.stdin.on("error", () => {});
    child.stdin.end(prompt);

    const timer = setTimeout(() => {
      outcome.timedOut = true;
      stopSession(child.pid);
    }, timeoutMs);

    const finish = () => {
      clearTimeout(timer);
      runningSessions.delete(child.pid);
    };
    child.on("error", (error) => {
      finish();
      reject(error);
    });
    child.on("close", () => {
      finish();
      resolve(outcome);
    });
  });
}
