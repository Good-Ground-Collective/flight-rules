import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const flat = (value: string): string => value.replace(/\s+/g, " ");
const read = (...parts: string[]): string =>
  readFileSync(join(root, ...parts), "utf8");

const doc = read("docs", "human-interaction.md");
const skill = (name: string): string => flat(read("skills", name, "SKILL.md"));

/** The text under a "## <heading>" line, up to the next "## " heading. Call it inside a test, so a missing heading fails that test by name. */
const sectionUnderHeading = (text: string, heading: string): string => {
  const start = text.indexOf(`## ${heading}\n`);
  expect(start, `section "${heading}" exists`).toBeGreaterThanOrEqual(0);
  const next = text.indexOf("\n## ", start + 1);
  return text.slice(start, next === -1 ? undefined : next);
};

describe("human interaction route order", () => {
  it("lists four routes in order: tools, mailbox commands, host mechanism, terminal text", () => {
    const routeLines = sectionUnderHeading(doc, "Route order")
      .split("\n")
      .filter((line) => /^\d\. /.test(line));
    expect(routeLines).toHaveLength(4);
    expect(routeLines[0]).toContain("`ask_human`");
    expect(routeLines[0]).toContain("`publish_artifact`");
    expect(routeLines[1]).toContain("`flight-rules ask`");
    expect(routeLines[1]).toContain("`flight-rules show`");
    expect(routeLines[2]).toContain("host's question mechanism");
    expect(routeLines[3]).toContain("Terminal text");
  });

  it("keeps the mailbox commands as the backup for sessions without the tools", () => {
    const routeOrder = sectionUnderHeading(doc, "Route order");
    expect(routeOrder).toContain("Without the tools, start at route 2");
    expect(flat(read("docs", "session-mailbox.md"))).toContain("backup route");
  });

  it("separates the tool from the SDK's own flight_rules_ask_human", () => {
    const routeOrder = sectionUnderHeading(doc, "Route order");
    expect(routeOrder).toContain("not the SDK's `flight_rules_ask_human`");
  });

  it("says agent types with their own tools list can't call the tools", () => {
    const routeOrder = sectionUnderHeading(doc, "Route order");
    expect(routeOrder).toContain(
      "An agent type with its own `tools` list can't call the tools",
    );
  });

  it("points the other docs at the same order instead of keeping their own", () => {
    expect(flat(read("docs", "native-orchestration.md"))).toContain(
      "an `ask_human` tool when the session has one, then the mailbox, then the available question mechanism",
    );
    expect(flat(read("docs", "session-mailbox.md"))).toContain(
      "[human-interaction](./human-interaction.md)",
    );
  });
});

describe("human interaction one-route rule", () => {
  it("makes the route that published or asked also revise, attach, wait and withdraw", () => {
    const oneRoute = sectionUnderHeading(doc, "Stay on one route");
    expect(oneRoute).toContain(
      "Whatever published an artifact or asked a question also revises it, attaches it, waits for it and withdraws it.",
    );
  });

  it("explains why the commands reject a tool-published artifact and delete a read answer", () => {
    const oneRoute = sectionUnderHeading(doc, "Stay on one route");
    expect(oneRoute).toContain(
      "`flight-rules ask --artifact` and `flight-rules show --artifact` reject",
    );
    expect(oneRoute).toContain(
      "`flight-rules ask --wait` deletes the answer it reads",
    );
  });

  it("says to leave a question that is no longer needed, as no tool withdraws one", () => {
    const collect = sectionUnderHeading(doc, "Return now, collect later");
    expect(collect).toContain("there is no tool to withdraw one");
    expect(collect.indexOf("there is no tool to withdraw one")).toBeLessThan(
      collect.indexOf("flight-rules ask --withdraw <id>"),
    );
  });

  it("names the background wait the tool's result names, before get_answer", () => {
    const collect = sectionUnderHeading(doc, "Return now, collect later");
    expect(collect.indexOf("names a background wait")).toBeGreaterThan(-1);
    expect(collect.indexOf("names a background wait")).toBeLessThan(
      collect.indexOf("`get_answer`"),
    );
  });

  it("never names the mailbox reader's own tooling, so the doc works for any reader", () => {
    expect(doc).not.toContain("dash-hooks");
    expect(doc).not.toMatch(/\bDash\b/);
  });

  it("limits the copy step to evidence this run captured, and never makes it a way round the folder limit", () => {
    const tools = flat(sectionUnderHeading(doc, "The tools"));
    expect(tools).toContain("The limit is deliberate.");
    expect(tools).toContain(
      "For evidence this run captured itself in the folder `qa evidence-dir` printed, copy the file to a temporary folder and publish the copy.",
    );
    expect(tools).toContain(
      "For any other file the tool refuses because of where it is, don't move it, copy it or switch routes to publish it: ask the owner when questions are on, or leave it out and say so when they are off.",
    );
  });

  it.each(["execute-work", "verify-ticket"])(
    "%s copies only its own evidence and leaves any other refused file out",
    (name) => {
      const text = skill(name);
      expect(text).toContain(
        'When `publish_artifact` refuses a file because of where it is, follow "Where it can publish from" in `flight-rules doc human-interaction`: copy only this run\'s own evidence, and leave out any other file and report `not shown: <reason>`.',
      );
    },
  );
});

describe("skills follow the human interaction rules", () => {
  it.each(["new", "break-down-work", "execute-work"])(
    "%s loads the doc and names the tools-first order, not only the commands",
    (name) => {
      const text = skill(name);
      expect(text).toContain("flight-rules doc human-interaction");
      expect(text).toMatch(/the tools first/);
    },
  );

  it("break-down-work points at the doc and the comments check without saying ask by a command", () => {
    const text = skill("break-down-work");
    expect(text).toContain(
      "Ask as `flight-rules doc human-interaction` describes, and after every answer check `flight-rules comments`.",
    );
    expect(text).not.toContain("Ask by `flight-rules doc");
    expect(flat(read("docs", "native-orchestration.md"))).not.toContain(
      "ask by the route order",
    );
  });

  it("new keeps its host fallback section and the command examples as the backup", () => {
    const text = skill("new");
    expect(text).toContain("**Host fallback.**");
    expect(text).toContain(
      "flight-rules ask --file <question json> --artifact <page id>",
    );
    expect(text.indexOf("On the commands route:")).toBeLessThan(
      text.indexOf("flight-rules show --file page.html"),
    );
  });

  it("leaves no skill that gives the ask or show commands without the tools or the rules", () => {
    const names = readdirSync(join(root, "skills"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    const givesCommands = names.filter((name) =>
      /flight-rules (ask|show) /.test(skill(name)),
    );
    expect(givesCommands).toEqual(
      expect.arrayContaining([
        "new",
        "break-down-work",
        "execute-work",
        "verify-ticket",
      ]),
    );
    for (const name of givesCommands) {
      const text = skill(name);
      const namesTools =
        text.includes("`ask_human`") || text.includes("`publish_artifact`");
      const loadsRules =
        text.includes("flight-rules doc human-interaction") &&
        text.includes("the tools first");
      expect(namesTools || loadsRules, `${name} gives only the commands`).toBe(
        true,
      );
    }
  });
});

describe("disabled questions", () => {
  it.each([
    ["orchestrate", "never call `ask_human`"],
    ["execute-work", "never call `ask_human`"],
    ["verify-ticket", "never calls `ask_human`"],
    ["reproduce-bug", "never invoke `ask`, call `ask_human`"],
    ["remediate-review", "never calls `ask_human`"],
    [
      "new",
      "never call `ask_human` or publish anything meant to draw an answer",
    ],
    ["break-down-work", "Do not call `ask_human`"],
  ])(
    "%s forbids calling ask_human when questions are off: %s",
    (name, sentence) => {
      expect(skill(name)).toContain(sentence);
    },
  );

  it("names ask_human and answer-drawing artifacts in the ticket subagent brief", () => {
    const text = skill("orchestrate");
    const brief = text.slice(
      text.indexOf("Load `execute-work` and run it in that worktree"),
    );
    const sentence = brief.slice(0, brief.indexOf("In the worktree the"));
    expect(sentence).toContain("human questions are disabled");
    expect(sentence).toContain("never call `ask_human`");
    expect(sentence).toContain(
      "never publish anything meant to draw an answer",
    );
  });

  it("applies the opt-in gate to the tools in the doc", () => {
    const gate = sectionUnderHeading(doc, "The opt-in gate");
    expect(gate).toContain("never call `ask_human`");
    expect(gate).toContain("never publish an artifact meant to draw an answer");
  });
});

describe("evidence is for the record", () => {
  it("defines the audience in the doc", () => {
    const record = sectionUnderHeading(doc, "Showing for the record");
    expect(record).toContain(
      "with `publish_artifact`, set `audience` to `record`",
    );
    expect(record).toContain(
      "Set `audience` to `owner` only for something made for the person to look at",
    );
  });

  it.each(["execute-work", "verify-ticket"])(
    "%s marks its evidence audience record before the commands",
    (name) => {
      const text = skill(name);
      const marking = text.indexOf("Mark all of it as for the record");
      expect(marking).toBeGreaterThan(-1);
      expect(
        text.indexOf("`audience` `record` with `publish_artifact`"),
      ).toBeGreaterThan(marking);
      expect(marking).toBeLessThan(
        text.indexOf("flight-rules show --file <image path>"),
      );
    },
  );

  it("verify-ticket still never asks or reads comments", () => {
    const text = skill("verify-ticket");
    expect(text).toContain("never calls `ask_human`");
    expect(text).toContain(
      "Never run `flight-rules ask` or `flight-rules comments`, and never call `ask_human`.",
    );
  });
});

describe("tool failures and results", () => {
  it("goes on to route 2 when a tool is missing or fails outright, and stays on the tools route for any result", () => {
    const order = sectionUnderHeading(doc, "Route order");
    const missing = order.indexOf("nothing was sent: go on to route 2");
    expect(missing).toBeGreaterThan(-1);
    expect(order.indexOf("A result that came back")).toBeGreaterThan(missing);
    expect(order).toContain(
      "stay on it. The one exception is an `ask_human` result saying nothing on the machine can deliver the question: ask in the terminal if you need the answer now.",
    );
  });

  it("sends the undeliverable question to plain terminal text and says why the host mechanism is skipped", () => {
    const order = flat(sectionUnderHeading(doc, "Route order"));
    expect(order).toContain(
      "Use plain terminal text there, not the host's question mechanism: something on the machine may take over that mechanism and hold the question for the same reader that can't be reached.",
    );
  });

  it("explains accepted, rejected and queued once, in the publish_artifact entry of the tools section", () => {
    const tools = sectionUnderHeading(doc, "The tools");
    const entry = tools.slice(tools.indexOf("**`publish_artifact`**"));
    expect(entry).toContain(
      "`accepted` (with a link when there is one) is the only result that means the person can see it",
    );
    expect(entry).toContain("under the same `artifactId`");
    expect(entry).toContain("never publish it again as a new artifact");
    expect(doc.split("never publish it again as a new artifact")).toHaveLength(
      2,
    );
  });

  it("says which get_answer outcomes are not an answer", () => {
    const tools = sectionUnderHeading(doc, "The tools");
    expect(tools).toContain("Withdrawn and cancelled are not an answer");
    expect(tools).toContain(
      "Refused means the question never reached the person",
    );
  });

  it.each(["execute-work", "verify-ticket"])(
    "%s reports queued and rejected evidence as not shown",
    (name) => {
      const text = skill(name);
      expect(text).toContain(
        "report `not shown: queued` for a `queued` result",
      );
      expect(text).toContain(
        "`not shown: rejected, <reasons>` for a `rejected` one",
      );
      expect(text).toContain(
        "Report an artifact by its id when `publish_artifact` returns `accepted` or `show` prints `route: mailbox` with an `artifactId`",
      );
    },
  );
});
