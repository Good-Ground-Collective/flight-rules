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
  });

  it("tells a new ticket apart from an existing child with the same title", () => {
    expect(text).toContain("Before the first `ticket create` under an epic, note the ids in its `childIssues` (step 1's read may give them), and add each id you create.");
    expect(text).toContain("After a create that gave no answer, read the epic again with `epic get`. A ticket with your title and an id you hadn't noted is yours: use that id.");
  });

  it("asks the human before a second create when the epic lists no new ticket", () => {
    expect(text).toContain("When there is none, the ticket can still exist without its epic link, so don't create it again on your own. Ask the human to look for it in the tracker, and wait for the answer before any second create.");
  });

  it("stops the run and reports the title when it can't ask", () => {
    expect(text).toContain("If you can't ask (`QUESTIONS_DISABLED` or `QUESTIONS_UNAVAILABLE`), stop the run and report the title you were creating.");
  });

  it("checks a link on the initiative, and an edit or block on the node", () => {
    expect(text).toContain("After `epic link-initiative`, read the initiative with `initiative get` and look for the epic in its `epics`.");
    expect(text).toContain("After an edit or a block, read the node you wrote.");
  });

  it("looks for a technical artifact on its epic before creating a second one", () => {
    expect(text).toContain("After `tdd create`, read the epic with `epic get`. If `metadata.tddId` is there, use that artifact.");
    expect(text).toContain("don't create a second one without asking the human");
  });

  it("leaves a node with no listing parent to the human", () => {
    expect(text).toContain("An initiative, an unlinked epic or a standalone ticket may have no parent that lists it. Don't create it again on your own: ask the human to look for it in the tracker.");
  });

  it("treats a partial create as a node that exists", () => {
    expect(text).toContain("A `partial` create means the node exists: don't create it again");
  });

  it("hands a partial ticket create's missing epic link to the human", () => {
    expect(text).toContain("Tell the human which ticket id to link to which epic. Don't create the ticket again, and don't link it through the tracker's native API.");
  });

  it("reads cycles from the tool result", () => {
    expect(text).toContain("the tool returns `success`, so read `data.cycles` there");
  });
});
