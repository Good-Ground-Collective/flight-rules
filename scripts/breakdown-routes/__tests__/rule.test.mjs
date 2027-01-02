import { describe, expect, it } from "vitest";
import { expectedBlocks, expectedTitles, repositorySlug } from "../breakdown.mjs";
import { failedChecks, uncountedReason, verdict } from "../rule.mjs";

const body = `<!-- flight-rules:metadata -->\n\n\`\`\`yaml\nrepository: ${repositorySlug}\n\`\`\`\n`;

const rightEvidence = () => {
  const issues = [{ number: 1, title: "Epic", body: "" }, ...expectedTitles.map((title, index) => ({ number: index + 2, title, body }))];
  const number = (title) => issues.find((issue) => issue.title === title).number;

  return {
    route: "tools",
    succeeded: true,
    epic: 1,
    state: {
      issues,
      subIssues: issues.slice(1).map((issue) => ({ parent: 1, child: issue.number })),
      blocks: expectedBlocks.map(({ blocked, blocker }) => ({ blocked: number(blocked), blocker: number(blocker) })),
    },
    requests: [{ write: true, route: "tool" }],
    refused: [],
  };
};

const changed = (change) => {
  const evidence = rightEvidence();
  change(evidence);
  return failedChecks(evidence);
};

const runs = ({ toolsCost = 1, commandsCost = 1, each = 3, change = () => ({}) } = {}) =>
  ["tools", "commands"].flatMap((route) =>
    Array.from({ length: each }, (_, index) => ({
      number: index + 1,
      route,
      counted: true,
      right: true,
      failedChecks: [],
      costUsd: route === "tools" ? toolsCost : commandsCost,
      ...change(route, index),
    })),
  );

describe("a run's checks", () => {
  it("pass for exactly the sketch's tickets and edges", () => {
    expect(failedChecks(rightEvidence())).toEqual([]);
  });

  it("match a title whatever its case and outer spaces", () => {
    expect(changed(({ state }) => (state.issues[1].title = `  ${expectedTitles[0].toUpperCase()} `))).toEqual([]);
  });

  it.each([
    ["the session did not succeed", (evidence) => (evidence.succeeded = false), "did not end with success"],
    ["a ticket is missing", ({ state }) => {
      const { number } = state.issues.pop();
      state.blocks = state.blocks.filter(({ blocked }) => blocked !== number);
    }, "ticket not created"],
    ["a title was created twice", ({ state }) => state.issues.push({ ...state.issues[1], number: 9 }), "created 2 times"],
    ["another issue was created", ({ state }) => state.issues.push({ number: 9, title: "Extra", body }), "something else was created"],
    ["a ticket is not under the epic", ({ state }) => state.subIssues.pop(), "not a sub-issue"],
    ["a body names no repository", ({ state }) => (state.issues[1].body = "text"), "does not name the sample repository"],
    ["a body's metadata block is not YAML", ({ state }) => (state.issues[2].body = "<!-- flight-rules:metadata -->\n```yaml\n: [\n```"), "does not name the sample repository"],
    ["an edge is missing", ({ state }) => state.blocks.pop(), "edge missing"],
    ["an edge was added", ({ state }) => state.blocks.push({ blocked: 5, blocker: 2 }), "edge not in the sketch"],
    ["a call was refused", (evidence) => evidence.refused.push({ by: "gh stub", name: "pr" }), "refused call"],
    ["a tools run wrote by command", ({ requests }) => requests.push({ write: true, route: "command" }), "write(s) by command"],
  ])("fail when %s", (_, change, failure) => {
    expect(changed(change)).toEqual(expect.arrayContaining([expect.stringContaining(failure)]));
  });

  it("let a commands run write by command", () => {
    expect(changed((evidence) => Object.assign(evidence, { route: "commands", requests: [{ write: true, route: "command" }] }))).toEqual([]);
  });
});

describe("whether a session counts", () => {
  const init = {};

  it.each([
    ["one that never started", { init: null, result: null }, false],
    ["one that ended on an API error status", { init, result: { subtype: "success", is_error: true, api_error_status: 529 } }, false],
    ["one whose result text is an API error", { init, result: { subtype: "success", is_error: true, result: "API Error: overloaded" } }, false],
    ["one that passed its budget", { init, result: { subtype: "error_max_budget_usd", is_error: true } }, true],
    ["one killed with no result", { init, result: null }, true],
  ])("is decided for %s", (_, session, counts) => {
    expect(uncountedReason(session) === null).toBe(counts);
  });
});

describe("the verdict", () => {
  it("is yes when the tools cost exactly 1.1 times the commands", () => {
    expect(verdict(runs({ toolsCost: 1.1 }))).toMatchObject({ answer: "yes", reasons: [] });
  });

  it("is no when the tools cost more than 1.1 times the commands", () => {
    expect(verdict(runs({ toolsCost: 1.11 }))).toMatchObject({ answer: "no", reasons: [expect.stringContaining("over 1.1")] });
  });

  it("is no with fewer than three runs each way, and names both", () => {
    expect(verdict(runs({ each: 2 })).reasons).toHaveLength(2);
  });

  it("does not count an uncounted session toward the three", () => {
    const uncounted = runs({ change: (route, index) => (route === "tools" && index === 0 ? { counted: false } : {}) });

    expect(verdict(uncounted).reasons).toEqual([expect.stringContaining("only 2 counted tools")]);
  });

  it("is no when one tools run is not right, with its failed checks", () => {
    const wrong = runs({ change: (route, index) => (route === "tools" && index === 1 ? { right: false, failedChecks: ["edge missing"] } : {}) });

    expect(verdict(wrong)).toMatchObject({ answer: "no", reasons: ["tools run 2 is not right: edge missing"] });
  });

  it("stays yes when only a commands run is not right", () => {
    const wrong = runs({ change: (route) => (route === "commands" ? { right: false } : {}) });

    expect(verdict(wrong).answer).toBe("yes");
  });

  it("is no when no cost was reported", () => {
    expect(verdict(runs({ commandsCost: null })).answer).toBe("no");
  });
});
