import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "skills", "break-down-work", "SKILL.md"), "utf8").replace(
  /\s+/g,
  " ",
);

describe("break-down-work walkthrough command checks", () => {
  it("checks walkthrough commands against the default branch", () => {
    expect(text).toContain("Check every walkthrough command against the default branch");
    expect(text).toContain("git show origin/HEAD:<dir>/go.mod");
  });

  it("sends the commands brief as deep and internal, on top of the other briefs", () => {
    expect(text).toContain("itself sent with `depth: deep` and `mode: internal`");
    expect(text).toContain("in addition to the one or two other cross-cutting briefs");
  });
});

describe("break-down-work repository handling", () => {
  it("decides one repository per ticket and shows it in the preview", () => {
    expect(text).toContain("Every ticket names exactly one repository");
    expect(text).toContain("show each ticket's **repository**");
  });

  it("scopes briefs and checks to the ticket's repository", () => {
    expect(text).toContain("`hints.repos: [owner/repo]`");
    expect(text).toContain("Send this brief once per repository in scope");
    expect(text).toContain("`flight-rules repository locate <owner/repo>`");
  });

  it("passes --repository when creating and editing tickets", () => {
    expect(text).toContain("--epic-id <epicId> --repository <owner/repo>");
    expect(text).toContain("ticket edit <ticketId> --body-file ticket.md --repository <owner/repo>");
  });

  it("carries epic sketch repositories into the created epic", () => {
    expect(text).toContain("Carry each Epic Sketch line's `(repo: owner/repo)` into the created epic's `### Ticket Sketch` lines");
  });

  it("researches each brief in its own repository clone and stops when none exists", () => {
    expect(text).toContain("pass the clone path in the brief");
    expect(text).toContain("stop and report it rather than researching the current checkout");
    expect(text).toContain("Research ran against each brief's repository clone");
  });
});

describe("break-down-work host mark", () => {
  it("reads the mark from sketch lines and the parent, and shows it in the preview", () => {
    expect(text).toContain("A sketch line may also end with `(sandbox: host)`");
    expect(text).toContain("its sketch line ends with `(sandbox: host)` or its parent is marked host");
    expect(text).toContain("Show `sandbox: host` on every marked child");
  });

  it("carries an initiative's mark onto its epics, including one created from a marked RFC", () => {
    expect(text).toContain("mark every epic you create under an initiative whose `initiative get` shows `metadata.sandbox: host`");
    expect(text).toContain('flight-rules initiative create --title "<title>" --body-file initiative-body.md --sandbox host');
  });

  it("passes --sandbox host when creating marked tickets", () => {
    expect(text).toContain("--epic-id <epicId> --repository <owner/repo> --sandbox host");
  });
});

describe("break-down-work tool route", () => {
  it("loads the tool route document", () => {
    expect(text).toContain("Run `flight-rules doc tool-route` and read the full output");
  });

  it("reads before trying again after a write that gives no answer", () => {
    expect(text).toContain("**When a write gives no answer, read before you try again**, by either route.");
    expect(text).toContain("read the parent with `epic get` and look for its title in `childIssues`");
    expect(text).toContain("Don't create it again on your own: ask the human to look for it in the tracker.");
  });
});
