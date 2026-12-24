import { afterEach, describe, expect, it, vi } from "vitest";
import { MissionRunError } from "../command.js";
import type { MissionRun } from "../../../mission-run/mission-run.schema.js";
import { removeTemporaryDirectories, setup, tracker } from "./mission-command-fixture.js";

afterEach(() => {
  vi.restoreAllMocks();
  removeTemporaryDirectories();
});

describe("MissionHoldCommand", () => {
  it("holds a run, keeps the first hold on a second one, and reports it in status across a settle", async () => {
    const { run, runs } = setup();
    await run(["start", "epic", "352"]);
    const held = { at: "2026-12-07T10:00:00Z", by: "octocat" };

    expect(await run(["hold", "epic", "352", "--by", "octocat"])).toEqual({ mission: "held", scope: "epic", id: "352", held });
    const stored = runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" }) as MissionRun;
    runs.write({ ...stored, held: { at: "2026-12-01T00:00:00Z", by: "octocat" } });
    expect(await run(["hold", "epic", "352", "--by", "someone-else"])).toMatchObject({ held: { at: "2026-12-01T00:00:00Z", by: "octocat" } });

    await run(["settle", "epic", "352", "354", "--reason", "parked"]);
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ held: { at: "2026-12-01T00:00:00Z", by: "octocat" } });
  });

  it("holds without a login, and unholds once", async () => {
    const { run } = setup();
    await run(["start", "epic", "352"]);

    expect(await run(["hold", "epic", "352"])).toMatchObject({ held: { by: null } });
    expect(await run(["unhold", "epic", "352"])).toEqual({ mission: "unheld", scope: "epic", id: "352" });
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ held: null });
    expect(await run(["unhold", "epic", "352"])).toEqual({ mission: "not held", scope: "epic", id: "352" });
  });

  it("writes a hold again when a concurrent write of the run dropped it", async () => {
    const { run, runs } = setup();
    await run(["start", "epic", "352"]);
    const key = { trackerIdentity: tracker, scope: "epic", id: "352" } as const;
    const before = runs.read(key) as MissionRun;
    const write = runs.write.bind(runs);
    vi.spyOn(runs, "write").mockImplementationOnce((next) => {
      write(next);
      write(before);
    });

    await run(["hold", "epic", "352"]);
    expect(runs.read(key)?.held).toMatchObject({ by: null });
  });

  it("fails a hold that every write of the run drops", async () => {
    const { run, runs } = setup();
    await run(["start", "epic", "352"]);
    const write = runs.write.bind(runs);
    vi.spyOn(runs, "write").mockImplementation((next) => write({ ...next, held: null }));

    const attempt = run(["hold", "epic", "352"]);
    await expect(attempt).rejects.toThrow(MissionRunError);
    await expect(attempt).rejects.toThrow("the hold of epic 352 did not persist");
  });

  it("fails an unhold that every write of the run drops", async () => {
    const { run, runs } = setup();
    await run(["start", "epic", "352"]);
    await run(["hold", "epic", "352"]);
    const write = runs.write.bind(runs);
    vi.spyOn(runs, "write").mockImplementation((next) => write({ ...next, held: { at: "2026-12-07T10:00:00Z", by: null } }));

    const attempt = run(["unhold", "epic", "352"]);
    await expect(attempt).rejects.toThrow(MissionRunError);
    await expect(attempt).rejects.toThrow("the unhold of epic 352 did not persist");
  });

  it("starts a fresh go-ahead unheld", async () => {
    const { run } = setup();
    await run(["start", "epic", "352"]);
    await run(["hold", "epic", "352"]);

    await run(["start", "epic", "352"]);
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ held: null });
  });

  it.each(["hold", "unhold"])("refuses to %s a mission with no stored run", async (command) => {
    const { run } = setup();
    await expect(run([command, "epic", "352"])).rejects.toThrow(/no go-ahead is stored for epic 352/);
  });

  it("refuses a --by that is not a login", async () => {
    const { run } = setup();
    await run(["start", "epic", "352"]);
    await expect(run(["hold", "epic", "352", "--by", "two words"])).rejects.toThrow(/invalid --by login/);
  });
});
