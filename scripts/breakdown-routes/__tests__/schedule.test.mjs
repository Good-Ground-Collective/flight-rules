import { describe, expect, it } from "vitest";
import { runAll, runOrder } from "../schedule.mjs";

const run = async ({ budgetUsd = 16, outcomes }) => {
  const started = [];
  const stopped = await runAll({
    order: runOrder(1),
    budgetUsd,
    runOne: async ({ route }) => ({ run: { route, counted: true, costUsd: 1, ...outcomes[started.length] } }),
    onRun: ({ run: done }) => started.push(done.route),
  });
  return { started, stopped };
};

describe("the runs", () => {
  it("alternate which route goes first", () => {
    expect(runOrder(3)).toEqual(["tools", "commands", "commands", "tools", "tools", "commands"]);
  });

  it("repeat once a session that does not count", async () => {
    const uncounted = { counted: false, costUsd: null };

    expect(await run({ outcomes: [uncounted, uncounted] })).toEqual({ started: ["tools", "tools", "commands"], stopped: null });
  });

  it("start no session when less than 2 dollars are left", async () => {
    const { started, stopped } = await run({ budgetUsd: 3, outcomes: [{ costUsd: 1.5 }] });

    expect(started).toEqual(["tools"]);
    expect(stopped).toContain("less than 2 left");
  });
});
