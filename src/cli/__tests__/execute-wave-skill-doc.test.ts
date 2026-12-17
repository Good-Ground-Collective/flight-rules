import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const wave = readFileSync(join(root, "skills", "execute-wave", "SKILL.md"), "utf8").replace(/\s+/g, " ");

const between = (start: string, end: string): string => {
  const from = wave.indexOf(start);
  const to = wave.indexOf(end, from + start.length);
  expect(from).toBeGreaterThanOrEqual(0);
  expect(to).toBeGreaterThan(from);
  return wave.slice(from, to);
};
const sections = {
  whole: (): string => wave,
  five: (): string => between("### 5. Confirm before spending", "### 6. Drain, up to the cap"),
  nine: (): string => between("### 9. Review hand-off", "### 10. Report"),
  guardrails: (): string => between("## Guardrails", "## Error handling"),
};
type Section = keyof typeof sections;

const present = (rows: [name: string, section: Section, sentence: string][]): void => {
  it.each(rows)("%s", (_name, section, sentence) => {
    expect(sections[section]()).toContain(sentence);
  });
};

describe("execute-wave shows its plan and asks in the same step", () => {
  present([
    ["shows the wave plan and asks for the go-ahead in the same step", "five", "Show the wave plan and ask for the go-ahead in the same step"],
    ["uses the route order of the human-interaction doc", "five", "by the route order of `flight-rules doc human-interaction`"],
    [
      "says the route order applies before any mission has started",
      "five",
      "That order applies here although no mission has started, so nothing on the host redirects the question.",
    ],
    ["writes the plan in a temporary folder, never in a checkout", "five", "Write the plan as a markdown file in a temporary folder, never in a checkout."],
    [
      "puts the tickets, repositories, bases and dropped tickets in the plan",
      "five",
      "It holds each ticket's id, its title and its repository, the count, each repository's base branch and what you dropped and why.",
    ],
    ["publishes the plan and attaches it to the question", "five", "Publish it, and ask with it attached."],
    ["checks pinned comments with the answer", "five", "Check pinned comments with the answer."],
    ["points to orchestrate's step 6 for recording, collecting and waiting", "five", "Record, collect and wait as `orchestrate`'s step 6 says"],
    ["records the go-ahead without a ticket", "five", "`mission question add` and no `--ticket`"],
    ["builds the key file and digest as orchestrate's step 3 says", "five", "Build the key file, the digest and `--asks` as `orchestrate`'s step 3 says"],
    ["starts the key file with the skill name", "five", "the first line is `skill execute-wave`"],
    ["has a repository line with no merge part", "five", "the repository line is `repository <owner/repo> base <branch>` with no merge part"],
    ["has no trust lines", "five", "there are no `trust` lines"],
    ["sets --asks to the exact short form", "five", "`--asks` is `execute-wave go-ahead, plan <digest>, <N> tickets`"],
    [
      "follows orchestrate's whole-text rule for which recorded go-ahead counts",
      "five",
      "A recorded go-ahead counts by the whole-text rule in `orchestrate`'s step 3, so an `orchestrate` go-ahead is not this one.",
    ],
    [
      "closes its go-ahead record on every exit path",
      "five",
      "Close the record with `mission question close` on every exit path, once the question is answered or dropped.",
    ],
    ["settles nothing, because it stores no run", "five", "This skill stores no run, so it settles nothing."],
    ["keeps the cost note", "five", "**Past five tickets, make the cost explicit** before asking."],
    ["keeps the subset offer", "five", "Offer to work a subset in that case, and let the user pick."],
    [
      "publishes nothing and returns QUESTIONS_DISABLED with questions off",
      "five",
      "With `allowHumanQuestions` false, publish nothing and return the go-ahead question as `QUESTIONS_DISABLED`.",
    ],
  ]);

  it("does not repeat step 6's rule about collecting a recorded question", () => {
    expect(sections.five()).not.toContain("is collected, not asked again");
  });

  it("states that an answer is waited for inside the turn once", () => {
    expect(wave.match(/inside the turn/g)).toHaveLength(1);
  });
});

describe("execute-wave asks its other questions the same way", () => {
  present([
    [
      "asks the preflight and reviewer questions with what they need shown in the same step",
      "five",
      "The preflight questions in step 2 and the reviewer question in step 9 are asked the same way",
    ],
    ["shows the PR list with the question on the complex route", "five", "On the `complex` route the PR list is shown with the question."],
    [
      "words the complex route as showing the list and asking in the same step",
      "nine",
      "show the `reasons` and the ordered PR list from `blocked` and, in the same step, ask the human which reviewer logins to request for each PR, in wave order. Then request them",
    ],
    ["asks the simple route's reviewer question as step 5 describes", "nine", "which reviewer logins to request, as step 5 describes."],
    ["points the orchestration context at orchestrate's step 6", "whole", "as `orchestrate`'s step 6 says (read it with the brief below)"],
  ]);
});

describe("execute-wave keeps what it did before", () => {
  present([
    ["leaves tickets' openQuestions unanswered in the report", "whole", "Tickets' `openQuestions` stay in the report and are not asked during the wave."],
    ["still never uses mission start", "guardrails", "Never use `mission start`; it arms the Stop hook past the wave boundary."],
    [
      "returns QUESTIONS_DISABLED or QUESTIONS_UNAVAILABLE when it cannot ask",
      "whole",
      "Otherwise return `QUESTIONS_DISABLED` or `QUESTIONS_UNAVAILABLE` with the unresolved question at a decision boundary",
    ],
  ]);
});
