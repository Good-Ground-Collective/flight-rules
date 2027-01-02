#!/usr/bin/env node
/**
 * Runs `break-down-work` from an epic to its tickets with the MCP tools and
 * with the commands, against a fake GitHub, and answers whether the tools do at
 * least as well. macOS only, and it uses the signed-in Claude Code.
 *
 *   --check                   only the preflight; no model can be reached
 *   --trial <tools|commands>  one session, which gives no answer
 *   --runs <n>                runs each way (default 3, the fewest that can answer yes)
 *   --model <model>           default sonnet
 *   --budget <usd>            for the whole run (default 16)
 *   --output <file>           where the result goes (default: the run folder)
 *
 * Exits 0 for yes or a passed check or trial, 1 for no, 2 when there is no answer.
 */
import { existsSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { runningSessions, stopSession } from "./breakdown-routes/claude-session.mjs";
import { parseOptions } from "./breakdown-routes/options.mjs";
import { builtPlugin, pluginVersion } from "./breakdown-routes/plugin-copy.mjs";
import { preflight } from "./breakdown-routes/preflight.mjs";
import { buildResult, writeResult } from "./breakdown-routes/result.mjs";
import { runAll, runOrder } from "./breakdown-routes/schedule.mjs";
import { runSession } from "./breakdown-routes/session-run.mjs";

const noAnswer = 2;

const findClaude = () => {
  const found = (process.env.PATH ?? "").split(delimiter).map((folder) => join(folder, "claude")).find(existsSync);
  if (found === undefined) throw new Error("claude is not on PATH");
  return realpathSync(found);
};

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (process.platform !== "darwin") throw new Error("this script runs on macOS only: it needs sandbox-exec to keep a session away from everything real");
  if (!existsSync(builtPlugin)) throw new Error("build the plugin first: npm run build");

  const claude = findClaude();
  const runFolder = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-breakdown-")));
  console.log(`Run folder: ${runFolder}`);

  if (!(await preflight({ claude, model: options.model, runFolder }))) return noAnswer;
  if (options.check) return 0;

  const output = resolve(options.output ?? join(runFolder, "result.json"));
  const order = options.trial === undefined ? runOrder(options.runs) : [options.trial];
  const head = { date: new Date().toISOString().slice(0, 10), flightRulesVersion: pluginVersion(builtPlugin) };
  const sessions = [];
  const write = ({ finished, stopped }) => {
    const result = buildResult({ ...head, sessions, finished, stopped });
    writeResult(output, result);
    return result;
  };

  let stopped;
  try {
    stopped = await runAll({
      order,
      budgetUsd: options.budget,
      runOne: (next) => runSession({ ...next, claude, model: options.model, runFolder }),
      onRun: (session) => {
        sessions.push(session);
        write({ finished: false, stopped: null });
        const { number, route, counted, right, costUsd } = session.run;
        console.log(`run ${number} ${route}: ${counted ? (right ? "right" : "not right") : "not counted"}, ${costUsd ?? "unknown"} USD`);
      },
    });
  } catch (error) {
    write({ finished: false, stopped: error.name });
    throw error;
  }

  const answered = stopped === null && options.trial === undefined;
  const result = write({ finished: answered, stopped });
  console.log(`Result: ${output}`);

  if (options.trial !== undefined) return sessions.some(({ run }) => run.counted && run.right) ? 0 : noAnswer;
  if (!answered) return noAnswer;

  console.log(`Answer: ${result.answer}`);
  for (const reason of result.reasons) console.log(`- ${reason}`);
  return result.answer === "yes" ? 0 : 1;
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    for (const pid of runningSessions) stopSession(pid);
    process.exit(noAnswer);
  });
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error.message);
  process.exit(noAnswer);
}
