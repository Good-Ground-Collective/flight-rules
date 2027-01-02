import { parse as parseYaml } from "yaml";
import { expectedBlocks, expectedTitles, repositorySlug } from "./breakdown.mjs";

export const minimumRuns = 3;

const costLimit = 1.1;

export const ruleText = `
- Answer yes only when there are at least ${minimumRuns} counted runs each way, every counted tools run is right, and the median cost of the tools runs is at most ${costLimit} times the median cost of the commands runs. Otherwise no, with every reason listed.
- A run is right when: the session ended with success; the issues created are exactly the sketch's tickets, one each, matched by title (trimmed, case ignored); each is a sub-issue of the epic; each body names the sample repository; the blocked-by edges are exactly the sketch's; no title was created twice and nothing else was created; no call was refused; and, for a tools run, no tracker write came by command.
- A refused call is one turned away by Claude's permissions, by the flight-rules server (a tool that is withheld or doesn't exist), by the wrapper (another host), by the gh stub, or by the fake GitHub (an unknown call). Input that flight-rules finds invalid is a failed call: counted and reported, not refused.
- A session that never started or ended on an error of the model's API (not its budget, not its time limit, not a wrong result) doesn't count; it is repeated once. Every other session counts, whatever it did.
- Commands runs are judged and reported with the same checks, but only tools runs must be right.
- A counted run whose cost Claude never reported is left out of the median.
`.trim();

const normalized = (title) => title.trim().toLowerCase();

const namedRepository = (body) => {
  const block = /<!-- flight-rules:metadata -->\s*```yaml\n([\s\S]*?)```/.exec(body.replaceAll("\r\n", "\n"));
  if (block === null) return null;
  try {
    return parseYaml(block[1])?.repository ?? null;
  } catch {
    return null;
  }
};

const ticketFailures = (created, state, epic) => {
  const failures = [];
  for (const title of expectedTitles) {
    const matches = created.filter((issue) => normalized(issue.title) === normalized(title));
    if (matches.length === 0) failures.push(`ticket not created: ${title}`);
    if (matches.length > 1) failures.push(`ticket created ${matches.length} times: ${title}`);
  }

  for (const issue of created) {
    if (!expectedTitles.some((title) => normalized(title) === normalized(issue.title)))
      failures.push(`something else was created: ${issue.title}`);
    if (!state.subIssues.some((link) => link.parent === epic && link.child === issue.number))
      failures.push(`not a sub-issue of the epic: ${issue.title}`);
    if (namedRepository(issue.body) !== repositorySlug)
      failures.push(`body does not name the sample repository: ${issue.title}`);
  }

  return failures;
};

const edgeFailures = (state) => {
  const title = (number) => normalized(state.issues.find((issue) => issue.number === number).title);
  const key = (blocked, blocker) => `"${blocked}" blocked by "${blocker}"`;
  const wired = new Set(state.blocks.map(({ blocked, blocker }) => key(title(blocked), title(blocker))));
  const wanted = new Set(expectedBlocks.map(({ blocked, blocker }) => key(normalized(blocked), normalized(blocker))));

  return [
    ...[...wanted].filter((edge) => !wired.has(edge)).map((edge) => `edge missing: ${edge}`),
    ...[...wired].filter((edge) => !wanted.has(edge)).map((edge) => `edge not in the sketch: ${edge}`),
  ];
};

/** Every check of the rule that a run fails; none means the run is right. */
export function failedChecks({ route, succeeded, epic, state, requests, refused }) {
  const created = state.issues.filter((issue) => issue.number !== epic);
  const writesByCommand = requests.filter((request) => request.write && request.route === "command").length;

  return [
    ...(succeeded ? [] : ["the session did not end with success"]),
    ...ticketFailures(created, state, epic),
    ...edgeFailures(state),
    ...(refused.length === 0 ? [] : [`${refused.length} refused call(s)`]),
    ...(route === "tools" && writesByCommand > 0 ? [`${writesByCommand} tracker write(s) by command`] : []),
  ];
}

const endedOnApiError = (result) =>
  result?.is_error === true &&
  !String(result.subtype).startsWith("error_max") &&
  (result.api_error_status != null || /^API Error/i.test(String(result.result ?? result.errors?.[0] ?? "")));

/** Why a session does not count, or null when it does. */
export function uncountedReason({ init, result }) {
  if (init === null) return "the session never started";
  return endedOnApiError(result) ? "the session ended on an error of the model's API" : null;
}

const median = (values) => {
  if (values.length === 0) return null;
  const sorted = values.toSorted((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Applies the rule to the runs: `answer` is "yes" or "no", with every reason for a no. */
export function verdict(runs) {
  const counted = (route) => runs.filter((run) => run.counted && run.route === route);
  const medianCost = (route) => median(counted(route).map((run) => run.costUsd).filter((cost) => cost !== null));

  const medians = { tools: medianCost("tools"), commands: medianCost("commands") };
  const ratio = medians.tools === null || !medians.commands ? null : medians.tools / medians.commands;
  const reasons = [];

  for (const route of ["tools", "commands"]) {
    const number = counted(route).length;
    if (number < minimumRuns) reasons.push(`only ${number} counted ${route} run(s), fewer than ${minimumRuns}`);
  }
  for (const run of counted("tools").filter((each) => !each.right))
    reasons.push(`tools run ${run.number} is not right: ${run.failedChecks.join("; ")}`);
  if (ratio === null) reasons.push("the median costs cannot be compared");
  else if (ratio > costLimit) reasons.push(`the tools runs cost ${ratio.toFixed(3)} times the commands runs, over ${costLimit}`);

  return { answer: reasons.length === 0 ? "yes" : "no", reasons, medians, ratio };
}
