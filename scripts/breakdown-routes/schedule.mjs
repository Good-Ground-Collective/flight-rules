/** Claude's own limit is 1.8 dollars and it may pass it by one answer, so no session starts with less than this left. */
export const sessionReserveUsd = 2;

/** The routes in the order they run: tools, commands, commands, tools, tools, commands, and so on. */
export const runOrder = (runs) =>
  Array.from({ length: runs }, (_, pair) => (pair % 2 === 0 ? ["tools", "commands"] : ["commands", "tools"])).flat();

/**
 * Runs each route of `order` through `runOne`, repeating once a session that
 * does not count. A counted session that reported no cost is charged the whole
 * reserve.
 * Calls `onRun` after every session, and returns why it stopped early, or null.
 */
export async function runAll({ order, budgetUsd, runOne, onRun }) {
  let spent = 0;
  let number = 0;

  for (const route of order) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (budgetUsd - spent < sessionReserveUsd) return `the budget of ${budgetUsd} dollars has less than ${sessionReserveUsd} left`;

      number += 1;
      const outcome = await runOne({ number, route });
      spent += outcome.run.costUsd ?? (outcome.run.counted ? sessionReserveUsd : 0);
      onRun(outcome);
      if (outcome.run.counted) break;
    }
  }

  return null;
}
