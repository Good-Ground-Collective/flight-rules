import { writeFileSync } from "node:fs";
import { ruleText, verdict } from "./rule.mjs";

/**
 * The result of the runs so far. It gives no answer until every planned run is
 * done, and never for a trial. It holds no name, path or session id of the
 * person or machine that ran it.
 */
export function buildResult({ date, flightRulesVersion, sessions, finished, stopped }) {
  const runs = sessions.map(({ run }) => run);
  const { answer, reasons, medians, ratio } = verdict(runs);
  const seen = (read) => [...new Set(sessions.map(read).filter(Boolean))];

  return {
    date,
    flightRulesVersion,
    claudeCodeVersions: seen((session) => session.claudeCodeVersion),
    models: seen((session) => session.model),
    rule: ruleText,
    setup: { prompt: sessions[0]?.prompt ?? null },
    answer: finished ? answer : null,
    reasons: stopped === null ? reasons : [stopped, ...reasons],
    medianCostUsd: medians,
    costRatio: ratio,
    totalCostUsd: runs.reduce((total, run) => total + (run.costUsd ?? 0), 0),
    runs,
  };
}

export const writeResult = (path, result) => writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`);
