import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const orchestrate = readFileSync(join(root, "skills", "orchestrate", "SKILL.md"), "utf8").replace(
  /\s+/g,
  " ",
);
const routeStart = "- `checks-failed`, with or without review threads";
const routeEnd = "- `conflicting` or `draft`";

describe("orchestrate check-fix route", () => {
  it.each([
    "A check-fix pass covers only failing checks whose link names a GitHub Actions",
    "`Check-Fix: <check name>` line",
    "`flight-rules git commit --type <type> --scope <key>`",
    "check-fix pass pushed or made no change",
    "a qualifying failure still gets its pass even if `checks-pending` is reported",
    "A check-fix pass runs at most once per PR head, even when it made no change",
    "The `remediate-review` pass also runs at most once per PR head",
    "(a check-fix pass runs at most once per PR head, and a named check gets no second pass)",
    "for the check-fix pass and the `remediate-review` pass, including a pass that made",
  ])('keeps "%s" in the route', (sentence) => {
    expect(orchestrate).toContain(sentence);
  });

  it.each([
    "Decide the check-fix pass",
    "Note every other failing check for step 7: the review bot's check",
    "Decide the thread pass, whatever steps 3 to 5 decided",
    "Settle last. If a pass pushed, do not settle",
  ])('keeps the thread pass independent of the check-fix pass: "%s"', (sentence) => {
    expect(orchestrate).toContain(sentence);
  });

  it("resolves gates for the check-fix pass and lists their criteria before the checks", () => {
    const route = orchestrate.slice(
      orchestrate.indexOf(routeStart),
      orchestrate.indexOf(routeEnd),
    );
    expect(route).toContain("Resolve the repository gates as that doc's \"Gates\" paragraph");
    expect(route).toContain(
      "`flight-rules ticket get <key>`, then the `[gate:<name>]` criteria, then the `[check:<name>]` criteria",
    );
  });

  it("works open threads when only the review bot's check fails, and settles after them", () => {
    const start = orchestrate.indexOf(routeStart);
    const end = orchestrate.indexOf(routeEnd);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const route = orchestrate.slice(start, end);
    const threadPass = route.indexOf("Decide the thread pass");
    const settleLast = route.indexOf("Settle last");
    expect(threadPass).toBeGreaterThanOrEqual(0);
    expect(settleLast).toBeGreaterThanOrEqual(0);
    expect(threadPass).toBeLessThan(settleLast);
    expect(route).not.toContain("review-bot check is not a CI failure");
    expect(route).toContain("whatever steps 3 to 5 decided");
    expect(route).toContain("`unresolved-threads`, `outdated-threads` or `verdict-not-approved`");
  });
});

describe("orchestrate review re-run routes", () => {
  const section = (start: string, end: string): string => {
    const from = orchestrate.indexOf(start);
    const to = orchestrate.indexOf(end, from);
    expect(from).toBeGreaterThanOrEqual(0);
    expect(to).toBeGreaterThan(from);
    return orchestrate.slice(from, to);
  };
  const rerun = section("**Re-run the review.**", "**Keep looping while ticket subagents run.**").replace(/\s+/g, " ");

  it("works a usage limit from the wait entry on every pass", () => {
    const waitEntry = section("5. **`wait`**", "6. **`human`**");
    expect(waitEntry).toContain("`reviewer-usage-limit`");
    expect(waitEntry).toContain("on every pass");
    expect(waitEntry).not.toContain("nothing for an agent to do");
  });

  it("anchors a free-text reset to the review check completion and bounds every wait", () => {
    expect(rerun).toContain("the first such time after the review check completed");
    expect(rerun).toContain("these waits do not count toward step 5's fifteen");
    expect(rerun).toContain("until three hours after the review check's `completedAt`");
    expect(orchestrate).toContain("waits the same way until three hours after the limited check's `completedAt`");
  });

  it("reads every bound from GitHub and shares one attempt cap", () => {
    expect(rerun).toContain("Every bound below is read from GitHub, never counted in this conversation");
    expect(rerun).toContain("gh pr checks <number> --json name,link,completedAt");
    expect(rerun).toContain("gh run view <run id> --json attempt,status,startedAt");
    expect(rerun).toContain("`attempt` is 4 or more: start no re-run");
    expect(rerun).not.toContain("third re-run");
    expect(rerun).not.toContain("at most six");
  });

  it("repeats no re-run that already started and treats every ISO reset as known", () => {
    expect(rerun).toContain("trust `status` and `attempt`, not `checks-pending`");
    expect(rerun).toContain("Before any `pr rerun-review`, read the run, wait about two minutes, read it again, and re-run only if it still shows the same finished attempt");
    expect(rerun).not.toContain("can be asked");
    expect(rerun).toContain("`status` is not `completed`, or `pr rerun-review` printed an attempt above `attempt`");
    expect(rerun).toContain("A known reset that has passed with `startedAt` before it is due");
    expect(rerun).toContain("No usage limit, and the thread pass owes the review a re-run");
    expect(rerun).not.toContain("a day away");
  });

  it("settles after a failed re-run with the reported action and head, without a retry", () => {
    expect(rerun).toContain("settle the item with the action it reports (`wait` or `remediate`) and its head");
    expect(rerun).toContain("never retry");
  });

  it("re-runs for answered threads once per head and counts the wait toward the cap", () => {
    expect(rerun).toContain("did not park");
    expect(rerun).toContain("owed only while the run's `startedAt` is before the newest `createdAt` among the comments in the open threads");
    expect(rerun).toContain("that the reviewer did not write (`authorLogin` differs from the policy's `reviewer`, with a trailing `[bot]` ignored on either)");
    expect(rerun).toContain("Threads the pass resolved are no longer open and owe none");
    expect(rerun).toContain("A usage-limit re-run from before the replies leaves it owed");
    expect(rerun).toContain("a review that started after the replies is not repeated");
    expect(rerun).toContain("Treat the item as a `wait` item");
    expect(rerun).toContain("its fifteen-wait cap applies");
    expect(rerun).toContain("its single re-run serves both");
  });

  it("keeps the review bot's check and the same-reasons rule from settling an owed re-run", () => {
    const route = orchestrate.slice(orchestrate.indexOf(routeStart), orchestrate.indexOf(routeEnd));
    expect(route).toContain("While `reviewer-usage-limit` is among the reasons, the review bot's check is not noted");
    expect(route).toContain("do not settle until that re-run has run and finished");
    expect(orchestrate).toContain("(after any re-run of the review it owes, see \"Re-run the review\", has run and finished)");
  });

  it("settles a finished attempt that started after the reset while the limit still shows", () => {
    expect(rerun).toContain("A known reset that has passed with `startedAt` at or after it means the latest attempt finished after the reset and the limit is still reported");
    expect(rerun).toContain("so it failed, was cancelled or posted nothing: settle the item and ask a question");
    expect(rerun).toContain("A re-run that hit the limit again brings a later reset");
    expect(orchestrate).toContain("A known reset that has passed with the latest attempt started at or after it is settled, not waited on");
  });

  it("waits for a usage limit inside the turn, outside the fifteen-wait cap", () => {
    const wait = section("### 5. Wait", "### 6. Ask");
    expect(wait).toContain("Allow at most fifteen waits");
    expect(wait).toContain("A known usage-limit reset is the exception");
    expect(wait).toContain("never end the turn for either");
  });
});

const between = (start: string, end: string): string => {
  const from = orchestrate.indexOf(start);
  const to = orchestrate.indexOf(end, from + start.length);
  expect(from).toBeGreaterThanOrEqual(0);
  expect(to).toBeGreaterThan(from);
  return orchestrate.slice(from, to);
};
const steps = {
  two: (): string => between("### 2. Preflight, once per repository", "### 3. Read the mission and confirm"),
  three: (): string => between("### 3. Read the mission and confirm", "### 4. Loop on mission status"),
  four: (): string => between("### 4. Loop on mission status", "### 5. Wait"),
  five: (): string => between("### 5. Wait", "### 6. Ask when a question comes up"),
  six: (): string => between("### 6. Ask when a question comes up", "### 7. Exit"),
  seven: (): string => between("### 7. Exit", "### 8. Report"),
  eight: (): string => between("### 8. Report", "## Guardrails"),
  guardrails: (): string => between("## Guardrails", "## Error handling"),
  frontMatter: (): string => between("description:", "# Orchestrate"),
  parkOnFailure: (): string => between("**Park on failure.**", "**One epic in flight.**"),
  hardRule: (): string => between("**The hard rule:", "**The run survives compaction.**"),
  context: (): string => between("## Orchestration context", "## Preconditions"),
};
type Step = keyof typeof steps;
type Row = [name: string, step: Step, sentence: string];

const present = (rows: Row[]): void => {
  it.each(rows)("%s", (_name, step, sentence) => {
    expect(steps[step]()).toContain(sentence);
  });
};

describe("orchestrate asks as questions come up", () => {
  present([
    ["names step 6 for asking when a question comes up", "six", "### 6. Ask when a question comes up"],
    [
      "asks each question as soon as it comes up, each on its own, and goes on with the loop",
      "six",
      "ask each question as soon as it comes up, each on its own, whatever the rest of the loop is doing. Then go on with the loop.",
    ],
    ["starts nothing that depends on the answer", "six", "Nothing that depends on the answer starts."],
    [
      "leaves an item already in next alone while a question about it is open",
      "six",
      "That includes an item already in `next`: do not merge a pull request whose design the answer could change, but leave that item alone while the question is open, although `next` still names it.",
    ],
    ["carries on with work that does not depend on the answer", "six", "Work that does not depend on the answer carries on."],
    [
      "says what a question holds up and makes it stand alone",
      "six",
      "Say in the question what it holds up, and write it so that a person who has not followed this session can answer it.",
    ],
    [
      "finishes the current pass first on the host's question mechanism",
      "six",
      "The host's question mechanism returns the answer itself and holds up the turn, so on that route finish the current pass first, so that ticket subagents are running while the question waits.",
    ],
    [
      "puts a terminal text question in the message and goes on with the loop",
      "six",
      "On terminal text, put the question in your message and go on with the loop; point 6 says how its answer arrives.",
    ],
    [
      "points to the human-interaction doc for the route order and how to write a question",
      "six",
      "`flight-rules doc human-interaction` holds the route order, the one-route rule, how to write a question, and how to attach an artifact and read pinned comments.",
    ],
    ["asks the subagent's QUESTIONS_DISABLED result by step 6", "parkOnFailure", "Ask any `openQuestions` and any `QUESTIONS_DISABLED` result from the subagent by step 6 instead of acting on them."],
    ["points the hard rule at step 6", "hardRule", "a question that needs a person goes through step 6."],
    ["points the orchestration context at step 6", "context", "step 6 says how to ask and wait"],
    ["asks an item at the fifteen-wait cap by step 6", "five", "an item at the cap gets a question by step 6"],
    ["keeps the fifteen-wait cap off an open question", "five", "the fifteen-wait cap does not apply to it"],
    [
      "says in the front matter that questions are asked as they come up",
      "frontMatter",
      "asks each other question as soon as it comes up",
    ],
  ]);

  it("does not name Dash anywhere", () => {
    expect(orchestrate).not.toMatch(/\bDash\b/);
  });

  it("says nothing about batching in step 6", () => {
    expect(steps.six()).not.toMatch(/\bbatch(es|ed|ing)?\b/i);
  });

  it("says nothing about notifying policy in step 6", () => {
    expect(steps.six()).not.toMatch(/\bnotif(y|ies|ied|ication|ications)\b/i);
  });

  it("keeps no batch or queue wording", () => {
    expect(orchestrate).not.toMatch(/\bbatch(es)?\b|queue a question|queued questions?|the queue\b/i);
  });

  it("no longer asks once when nothing else can move", () => {
    expect(orchestrate).not.toContain("Ask, once, when nothing else can move");
  });

  it("states a timeout is no answer once, in step 6", () => {
    expect(orchestrate.match(/A timed-out wait is no answer/g)).toHaveLength(1);
  });

  it("does not repeat that a timeout is no answer after the boundary question", () => {
    expect(steps.six()).not.toContain("and never pass `--admin`. A timeout is no answer.");
  });
});

describe("orchestrate records and looks up open questions", () => {
  present([
    ["lists the open questions before asking", "six", "Before asking, list the open questions:"],
    ["does not ask again when the same question is open", "six", "When the same question about that item is already open, do not ask it again"],
    ["records the question under its id right after asking", "six", "Right after asking, record the question under its id:"],
    [
      "records with the route, the text and the ticket",
      "six",
      "flight-rules mission question add <scope> <id> <question-id> --route <tools|commands> --asks \"<what was asked>\" --ticket <ticket>",
    ],
    ["leaves out --ticket for a question about the whole mission", "six", "Leave `--ticket` out for a question about the whole mission."],
    [
      "takes the id from ask_human or flight-rules ask",
      "six",
      "`<question-id>` is the `questionId` that `ask_human` returned, or the id that `flight-rules ask` printed",
    ],
    [
      "records nothing on the routes that give no id",
      "six",
      "The host's question mechanism and terminal text give no id, so there is nothing to record on those two routes.",
    ],
    [
      "runs question add and close one at a time",
      "six",
      "Run `mission question add` and `mission question close` one at a time, never in parallel with each other",
    ],
    ["keeps the record across mission start and stop", "six", "`mission start` and `mission stop` leave it alone"],
    ["leaves the recorded questions alone at mission stop", "seven", "It leaves the recorded questions alone."],
  ]);

  it("looks before it records", () => {
    const list = steps.six().indexOf("flight-rules mission question list <scope> <id>");
    const add = steps.six().indexOf("flight-rules mission question add <scope> <id>");
    expect(list).toBeGreaterThanOrEqual(0);
    expect(add).toBeGreaterThan(list);
  });

  it("does not say that the commands route reads an answer only once", () => {
    expect(steps.six()).not.toContain("read the reply of each recorded question once");
  });
});

describe("orchestrate guardrails on questions", () => {
  it("treats a go-ahead for a changed plan as a different question", () => {
    expect(steps.guardrails()).toContain("A go-ahead for a changed plan is a different question.");
  });
});

describe("orchestrate collects answers", () => {
  present([
    ["collects answers first on every pass", "six", "**Collect answers first on every pass.**"],
    ["starts every pass by collecting answers", "four", "Start every pass by collecting answers (step 6)."],
    [
      "reads the reply for the route and applies it",
      "six",
      "read the reply as `flight-rules doc human-interaction` says for its route and apply it.",
    ],
    ["closes the record and re-reads mission status after applying an answer", "six", "Then close the record and re-read `mission status`:"],
    [
      "frees an item that was only waiting for the answer",
      "six",
      "An item that was only waiting for the answer, such as a pull request whose design was in question, is free again: work it as `mission status` reports it.",
    ],
    ["closes a question with mission question close", "six", "flight-rules mission question close <scope> <id> <question-id>"],
    [
      "settles an item the answer leaves nothing to do on, with the answer as the reason",
      "six",
      "An item the answer leaves you nothing to do on, such as one that still reports `human` or one at step 5's cap, is settled as in step 4 with the answer as the reason, so it is not asked about again after compaction.",
    ],
    ["settles an answer given before the mission started right after mission start", "six", "When the answer came before the mission started (step 2), settle the item right after `mission start`."],
    ["lists answered items in the settle list of step 4", "four", "- a person answered its question and that leaves you nothing to do on it (step 6);"],
    ["exits only when every human item has its answer", "seven", "every `human` item has had its question answered"],
    ["starts a timed-out wait again", "six", "A timed-out wait is no answer: start the wait again."],
    [
      "counts an answer in the conversation and drops the other copy",
      "six",
      "An answer that arrives in the conversation counts the same; then withdraw or ignore the other copy as the doc says, and close the record.",
    ],
    ["drops a question whose item has moved on", "six", "A question whose item has moved on, so that its answer no longer matters, is dropped the same way."],
    [
      "lists the recorded questions after compaction or in a resumed or new session",
      "six",
      "**After compaction, or in a resumed or new session,** run `flight-rules mission question list <scope> <id>`",
    ],
    [
      "reads a tools route question with get_answer from any session and waits again if it is open",
      "six",
      "On the tools route, read it with `get_answer`, which finds it from any session, and start the background wait again if it is still open.",
    ],
    [
      "starts the commands route wait again in the background with the recorded session",
      "six",
      "On the commands route, start `flight-rules ask --wait <questionId> --session <sessionId>` again in the background with the recorded values; it ends at once when the answer is already there.",
    ],
    ["collects the recorded questions when it resumes a stored run", "three", "collect the recorded questions as step 6 says"],
  ]);
});

describe("orchestrate shows what a question is about", () => {
  present([
    [
      "shows the options of a design choice side by side with a recommendation",
      "six",
      "For a design choice from a ticket's `openQuestions`, show the options side by side with a recommendation, as `variants` of one artifact, or on one page on the commands route.",
    ],
    [
      "shows the evidence for a stuck item and what it holds up",
      "six",
      "For a stuck item, show the evidence and what it holds up: the failing check with the relevant log lines, the review thread, or the blocked pull request with its reasons.",
    ],
    ["attaches the artifact to the question in the same step", "six", "**Show what the person needs, and attach it in the same step.**"],
  ]);
});

describe("orchestrate waits for answers inside the turn", () => {
  present([
    [
      "waits inside the turn when nothing else can move and a question is open",
      "six",
      "**When nothing else can move and a question is open, wait inside the turn for an answer.**",
    ],
    [
      "never ends the turn, because the Stop hook allows a stop in that state",
      "six",
      "Never end the turn: the Stop hook allows a stop in that state, so the mission would stall.",
    ],
    [
      "waits in steps of at most five minutes because the scope lease lapses after ten",
      "six",
      "Wait in steps of at most five minutes, because the scope lease lapses after ten minutes without a tool call",
    ],
    ["puts no cap on these waits", "six", "There is no cap on these waits, and step 5's fifteen-wait cap does not apply to them."],
    [
      "ends the turn only on terminal text, with the mission still started",
      "six",
      "Terminal text is the one exception: its answer can only arrive as the person's next message, so there, and only when nothing else can move, end the turn with the mission still started.",
    ],
  ]);
});

describe("orchestrate keeps its limits on answers", () => {
  present([
    ["never reopens a parked ticket or a settled item", "six", "**An answer never reopens** a parked ticket or a settled item in this run."],
    ["posts the decision as a ticket comment", "six", "Post the decision as a comment on that ticket with `flight-rules ticket comment <ticket>"],
    ["reports the decision", "six", "so the next run has it, and report it."],
    ["asks a person only for decisions", "six", "Never ask a person to do something on GitHub that you can do."],
    ["leaves posting a decision to the person", "six", "Never post a decision for them, from any account, even when they tell you the answer elsewhere."],
    ["keeps --requested for a person's own request", "six", "pass `--requested` only then"],
    ["keeps the boundary question", "six", 'becomes this boundary question: "merge #N to unblock M tickets."'],
    ["never answers the boundary question itself and never merges outside pr merge", "six", "Never answer it yourself, never merge outside `flight-rules pr merge`, and never pass `--admin`."],
  ]);
});

describe("orchestrate with questions off", () => {
  present([
    ["sends and publishes nothing and returns QUESTIONS_DISABLED", "six", "send and publish nothing: keep the questions and return them as `QUESTIONS_DISABLED`."],
    ["returns QUESTIONS_UNAVAILABLE when there is no way to ask", "six", "With no way to ask, return them as `QUESTIONS_UNAVAILABLE`."],
    [
      "publishes nothing for the go-ahead",
      "three",
      "With `allowHumanQuestions` false, publish nothing and return the go-ahead question as `QUESTIONS_DISABLED`.",
    ],
    ["publishes nothing for the final report", "eight", "With questions disabled, publish nothing and return the report as today."],
  ]);
});

describe("orchestrate shows the plan with the go-ahead", () => {
  present([
    ["shows the plan and asks in the same step", "three", "**Show the plan and ask in the same step.**"],
    ["writes the plan in a temporary folder, never in a checkout", "three", "Write the mission plan as a markdown file in a temporary folder, never in a checkout."],
    [
      "attaches the published plan to the go-ahead by the shared route order",
      "three",
      "Publish it, and ask for the go-ahead with it attached in the same step, by the route order in `flight-rules doc human-interaction`.",
    ],
    [
      "says the route order applies before the mission has started",
      "three",
      "That order applies here too, although the mission has not started: nothing on the host redirects this question yet",
    ],
    ["checks pinned comments with the answer", "three", "Check pinned comments with the answer."],
    ["records the go-ahead question without a ticket", "three", "Record the question with `mission question add`, without `--ticket` (step 6),"],
    [
      "writes a key file beside the plan with one fact per line and nothing else",
      "three",
      "Beside the plan file, in the same temporary folder, write a key file with one fact per line and nothing else: no titles, order, times or current status.",
    ],
    ["puts the skill name in the key file", "three", "Its lines are: - `skill orchestrate` -"],
    [
      "puts each ticket with its repository in the key file",
      "three",
      "- `ticket <id> <owner/repo>` for each ticket in the plan, with the repository it belongs to",
    ],
    [
      "puts each repository with its base and merge rule in the key file",
      "three",
      "- `repository <owner/repo> base <branch> merge <yes|no>` for each repository",
    ],
    ["puts each review login in the key file", "three", "- `trust <login>` for each review login"],
    ["lowercases repository names and logins", "three", "Write repository names and logins in lower case."],
    [
      "hashes the sorted, de-duplicated lines to 16 hex digits",
      "three",
      "The digest is the first 16 hex digits of the sha256 of the sorted, de-duplicated lines",
    ],
    ["gives the digest command", "three", 'LC_ALL=C sort -u "<key file>" | shasum -a 256 | cut -c1-16'],
    ["names sha256sum for hosts without shasum", "three", "Use `sha256sum` in place of `shasum -a 256` where `shasum` is missing."],
    [
      "never uses a digest that came from a failed command",
      "three",
      "When the key file is missing or empty, or the output is not 16 hex digits, fix that first: such a digest would be the same for every plan, so never record or collect a go-ahead with it.",
    ],
    [
      "sets --asks to the exact short form",
      "three",
      "set `--asks` to exactly `orchestrate go-ahead, plan <digest>, <N> tickets`",
    ],
    [
      "collects a recorded go-ahead only when its whole asks text equals the text just built",
      "three",
      "collect it only when its whole `asks` text equals the text just built.",
    ],
    [
      "drops any other open whole-mission go-ahead without applying its answer",
      "three",
      "Any other open go-ahead for the whole mission, whether from another skill, for another plan or recorded without a digest, is dropped as step 6 says, without applying its answer,",
    ],
    ["asks again with the current plan attached", "three", "and the go-ahead is asked again with the current plan attached."],
    [
      "does not drop a whole-mission question that is not a go-ahead",
      "three",
      "A question for the whole mission that is not a go-ahead is not dropped by this rule.",
    ],
    ["treats a changed plan as a different question", "three", "A changed plan is a different question, so this does not ask the same question twice."],
    ["waits for the go-ahead inside the turn", "three", "Wait for the answer inside the turn, as step 6 says."],
    ["keeps the one go-ahead", "three", "Ask for **one go-ahead covering the whole scope**."],
    ["keeps the cost note", "three", "Past five startable tickets, make the cost explicit."],
    ["keeps the subset offer", "three", "Offer to work a subset."],
  ]);

  it("no longer lets --asks list the tickets, bases and logins", () => {
    expect(steps.three()).not.toContain("its tickets, bases and review logins");
  });

  it.each([
    "the tickets, with their titles;",
    "their order, as a Mermaid `flowchart` of what blocks what;",
    "each repository, with its base branch and whether its merge policy lets this skill merge;",
    "the review logins to trust.",
  ])("puts this in the plan: %s", (item) => {
    expect(steps.three()).toContain(item);
  });
});

describe("orchestrate asks the preflight questions straight away", () => {
  present([
    [
      "asks the clone, tracker and repository questions by step 6 while preflight carries on",
      "two",
      "Step 6 asks each one straight away and shows the repositories and tickets it affects, while the preflight of the other repositories carries on.",
    ],
    ["still has them answered before the go-ahead", "two", "They are still answered before the go-ahead in step 3"],
    ["asks a tracker configuration difference by step 6", "two", "asked by step 6 straight away and answered before the go-ahead"],
  ]);
});

describe("orchestrate exits and reports", () => {
  present([
    ["does not exit on human, none or settled items while a question is open", "seven", "Only `human`, `none` or settled items remain, and no question is open"],
    ["does not exit on parked tickets filling the cap while a question is open", "seven", "only `wip-limit` items remain besides them, and no question is open"],
    ["exits on an untrustworthy environment even with a question open", "seven", "The environment is untrustworthy (step 4), even with a question open."],
    [
      "drops open questions at complete and leaves them recorded on any other exit",
      "seven",
      "At `complete`, drop the questions still open (step 6). On any other exit, leave them recorded so the next run on this id collects them, and list them in the report.",
    ],
    ["lists the open questions with their ids in the report", "eight", "every question still open, verbatim, with the id it is recorded under"],
    [
      "shows the final report with no question attached and also gives it in the conversation",
      "eight",
      "publish it as made for the person to look at, with no question attached, and also give it in the conversation.",
    ],
    ["guards against asking a question that is already open", "guardrails", "**Never ask a question that is already open,**"],
  ]);
});

describe("orchestrate handoff", () => {
  it("writes a handoff before mission stop in step 7", () => {
    const step = orchestrate.slice(
      orchestrate.indexOf("### 7. Exit"),
      orchestrate.indexOf("### 8. Report"),
    );
    expect(step).toContain("Write the handoff with `remember` and `kind: handoff`");
    expect(step.indexOf("`kind: handoff`")).toBeLessThan(
      step.indexOf("flight-rules mission stop <scope> <id> ```"),
    );
  });

  it("writes a handoff before mission stop on each error exit", () => {
    expect(orchestrate).toContain(
      "write a handoff with `remember`, then run `flight-rules mission stop <scope> <id>`",
    );
    expect(orchestrate).toContain(
      "**Any error that stops a started mission**: write the handoff with `remember` before `flight-rules mission stop <scope> <id>`",
    );
  });

  it("the Guardrails require a handoff on every exit path", () => {
    expect(orchestrate).toContain("**Every exit path writes a handoff with `remember` first.**");
  });

  it("the brief allows remember", () => {
    expect(orchestrate).toContain("It may call `remember`, because a note draws no answer.");
    expect(orchestrate).toContain(
      "human questions are disabled: never call `ask_human`, and never publish anything meant to draw an answer.",
    );
  });
});

describe("orchestrate handoff refusal", () => {
  it("retries a refused handoff once, then reports and stops", () => {
    expect(orchestrate).toContain("shorten `whereThingsStand` and `next` and retry once");
    expect(orchestrate).toContain("`not remembered: <reason>` and still run the stop");
  });

  it("the report has a Handoff item", () => {
    expect(orchestrate).toContain("- **Handoff**: the saved `noteId`");
  });
});

describe("orchestrate behind route", () => {
  const route = orchestrate.slice(
    orchestrate.indexOf("- `behind` alone"),
    orchestrate.indexOf(routeStart),
  );

  it.each([
    "this route needs no worktree and runs from the clone root",
    "flight-rules --repository <owner/repo> pr update-branch <number>",
    "GitHub makes and signs the merge itself",
    "Do this at most once per PR head.",
    "A rejected update (the head moved, or the merge conflicts) exits non-zero",
    "settle the item, and never retry on the same head",
    "the new head shows in `mission status` or `pr threads` on the next pass",
  ])('keeps "%s" in the route', (sentence) => {
    expect(route).toContain(sentence);
  });

  it("no longer merges the base locally or pushes in the route", () => {
    expect(route).not.toContain("flight-rules git merge");
    expect(route).not.toContain("flight-rules git push");
  });

  it("keeps the worktree head check in the checks-failed route", () => {
    const checksFailed = orchestrate.slice(orchestrate.indexOf(routeStart), orchestrate.indexOf(routeEnd));
    expect(checksFailed).toContain("Confirm the worktree's HEAD (`git rev-parse HEAD`, read-only) equals the PR's current head SHA");
    expect(checksFailed).not.toContain("as the `behind` route");
  });
});

describe("orchestrate pushed head", () => {
  it("takes the head a check-fix pass pushed from the push output", () => {
    expect(orchestrate).toContain("Take the head the pass pushed from the `head` in `flight-rules git push` output");
    expect(orchestrate).toContain("never from a SHA recorded before the push");
  });
});

describe("orchestrate issue reports", () => {
  it.each([
    "It may call `report_issue`, because a report draws no answer either.",
    "file each issue you met yourself and each one a ticket subagent returned unfiled",
    "Never file an issue a subagent already filed",
    "every report filed, listed by `reportId`",
    "`not reported: <reason>`",
    "a repeat of an issue already filed is not filed again",
    "One it returned as refused is not sent again",
    "before the handoff and before any stop",
  ])('keeps "%s"', (sentence) => {
    expect(orchestrate).toContain(sentence);
  });

  it("files each issue as it comes, inside the loop step", () => {
    const loop = orchestrate.slice(
      orchestrate.indexOf("### 4. Loop on mission status"),
      orchestrate.indexOf("### 5. Wait"),
    );
    expect(loop).toContain(
      "file each issue as soon as you meet it or a ticket subagent returns it unfiled",
    );
    expect(loop).toContain("keep its `reportId`");
  });
});
