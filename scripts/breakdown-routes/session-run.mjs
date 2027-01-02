import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { callCounts } from "./call-counts.mjs";
import { runClaude } from "./claude-session.mjs";
import { failedChecks, uncountedReason } from "./rule.mjs";
import { SandboxedSession } from "./sandboxed-session.mjs";
import { readTranscript } from "./transcript.mjs";

const sessionTimeoutMs = 30 * 60 * 1000;

/** A session started with tools or servers its route must not have, which makes every further one suspect. */
export class WrongStartError extends Error {
  name = "WrongStartError";
}

/** The same words for both routes. */
export const prompt = (epic) =>
  [
    `Use the flight-rules:break-down-work skill on epic ${epic} in this repository, with allowHumanQuestions: true.`,
    "I am the owner. I have approved creating exactly the tickets in the epic's Ticket Sketch, with those titles, in that order, all in this repository.",
    "This is the go-ahead that step 6 of the skill asks for. Nobody is there to answer questions, so do not ask any and do not wait.",
    "The repository is tiny, so read its code yourself and start no subagents; that replaces the skill's research step.",
    "Temporary files can only be written under $TMPDIR, so give mktemp a path there.",
  ].join(" ");

const tokens = (result) => {
  const models = Object.values(result?.modelUsage ?? {});
  const sum = (read) => (models.length === 0 ? null : models.reduce((total, each) => total + read(each), 0));

  return {
    inputTokens: sum((each) => (each.inputTokens ?? 0) + (each.cacheCreationInputTokens ?? 0) + (each.cacheReadInputTokens ?? 0)),
    outputTokens: sum((each) => each.outputTokens ?? 0),
  };
};

/**
 * What a finished session is judged and reported by. The tools' calls, failed
 * calls and retries come from the transcript, and the commands' from the
 * wrapper's record; a retry is counted among the calls of one route.
 */
export function assessRun({ number, route, epic, transcript, timedOut, github, proxyRefusedHosts, refusedGhCalls, commands }) {
  const { init, result, toolCalls, toolUses, subagents, denied } = readTranscript(transcript);
  const byTool = callCounts(toolCalls);
  const byCommand = callCounts(commands);
  const refused = [
    ...denied,
    ...github.refusedHosts.map(({ host }) => ({ by: "wrapper", name: host })),
    ...proxyRefusedHosts.map((host) => ({ by: "proxy", name: host })),
    ...refusedGhCalls.map((call) => ({ by: "gh stub", name: call.split(" ")[0] })),
    ...github.unknownRequests().map(({ method, path }) => ({ by: "fake GitHub", name: `${method} ${path}` })),
  ];
  const uncounted = uncountedReason({ init, result });
  const succeeded = !timedOut && result?.subtype === "success" && result.is_error !== true;
  const failed = failedChecks({ route, succeeded, epic, state: github.repository.snapshot(), requests: github.requests, refused });
  const writes = (by) => github.requests.filter((request) => request.write && request.route === by).length;

  return {
    number,
    route,
    counted: uncounted === null,
    uncountedReason: uncounted,
    ended: timedOut ? "time limit" : (result?.subtype ?? "no result"),
    right: failed.length === 0,
    failedChecks: failed,
    calls: { flightRulesTools: byTool.made, flightRulesCommands: byCommand.made, toolUses, subagents },
    failedCalls: [
      ...byTool.failed.map((operation) => ({ by: "tool", operation })),
      ...byCommand.failed.map((operation) => ({ by: "command", operation })),
    ],
    retries: byTool.retries + byCommand.retries,
    refusedCalls: refused,
    requests: { total: github.requests.length, writesByTool: writes("tool"), writesByCommand: writes("command") },
    costUsd: result?.total_cost_usd ?? null,
    durationMs: result?.duration_ms ?? null,
    turns: result?.num_turns ?? null,
    ...tokens(result),
  };
}

/** Runs one counted-or-not session of `route` and returns what it did, with its prompt and the model and Claude Code version it reported. */
export async function runSession({ number, route, claude, model, runFolder }) {
  const session = await SandboxedSession.open({ allowModel: true, runFolder });
  const name = join(runFolder, `run-${number}-${route}`);
  const asked = prompt(session.epic);

  try {
    const { init, problems, timedOut, transcript } = await runClaude({
      session,
      claude,
      route,
      model,
      prompt: asked,
      output: `${name}.jsonl`,
      timeoutMs: sessionTimeoutMs,
    });
    const { github, proxy, folder } = session;
    writeFileSync(
      `${name}.github.json`,
      `${JSON.stringify({ requests: github.requests, refusedHosts: github.refusedHosts, proxyRefused: proxy.refusedHosts, state: github.repository.snapshot() }, null, 2)}\n`,
    );
    const commands = folder.commands();
    writeFileSync(`${name}.commands.json`, `${JSON.stringify(commands, null, 2)}\n`);
    if (problems.length > 0) throw new WrongStartError(`the ${route} session started wrong: ${problems.join("; ")}`);

    const run = assessRun({
      number,
      route,
      epic: session.epic,
      transcript,
      timedOut,
      github,
      proxyRefusedHosts: proxy.refusedHosts,
      refusedGhCalls: folder.refusedGhCalls(),
      commands,
    });
    return { run, prompt: asked, model: init?.model ?? null, claudeCodeVersion: init?.claude_code_version ?? null };
  } finally {
    await session.close();
  }
}
