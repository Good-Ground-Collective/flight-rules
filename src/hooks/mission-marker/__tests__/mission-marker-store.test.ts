import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MissionMarkerStore } from "../mission-marker-store.js";
import type { MissionMarker } from "../mission-marker.schema.js";

const directories: string[] = [];
const temporary = (): string => {
  const directory = mkdtempSync(join(tmpdir(), "flight-rules-mission-marker-"));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const marker = (sessionId: string): MissionMarker => ({
  v: 1,
  harness: "claude-code",
  sessionId,
  scope: "epic",
  id: "352",
  repositoryRoot: "/repo",
  startedAt: "2026-12-06T14:00:00Z",
  consecutiveBlocks: 0,
  lastFingerprint: null,
});

describe("MissionMarkerStore", () => {
  it("keeps markers under the flight-rules home, private to the user", () => {
    const home = temporary();
    const fallback = temporary();
    const store = new MissionMarkerStore({ env: { FLIGHT_RULES_HOME: home } });
    expect(store.folder()).toBe(join(home, "missions", "markers"));
    expect(new MissionMarkerStore({ env: {}, home: fallback }).folder()).toBe(join(fallback, ".flight-rules", "missions", "markers"));

    store.write(marker("s1"));
    expect(statSync(store.folder()).mode & 0o777).toBe(0o700);
    expect(statSync(join(store.folder(), "claude-code-s1.json")).mode & 0o777).toBe(0o600);
  });

  it("round-trips a marker per harness and session and removes it", () => {
    const store = new MissionMarkerStore({ env: { XDG_STATE_HOME: temporary(), FLIGHT_RULES_HOME: temporary() } });
    store.write(marker("s1"));
    store.write({ ...marker("s2"), id: "9" });

    expect(store.read("claude-code", "s1")).toEqual(marker("s1"));
    expect(store.read("claude-code", "s2")?.id).toBe("9");
    expect(store.read("codex", "s1")).toBeUndefined();

    store.remove("claude-code", "s1");
    expect(store.read("claude-code", "s1")).toBeUndefined();
    expect(store.read("claude-code", "s2")).toBeDefined();
  });

  it("updates only the loop guard fields and ignores a session without a marker", () => {
    const store = new MissionMarkerStore({ env: { XDG_STATE_HOME: temporary(), FLIGHT_RULES_HOME: temporary() } });
    expect(store.update("claude-code", "s1", { consecutiveBlocks: 1 })).toBeUndefined();

    store.write(marker("s1"));
    store.update("claude-code", "s1", { consecutiveBlocks: 2, lastFingerprint: "start,merge" });

    expect(store.read("claude-code", "s1")).toEqual({ ...marker("s1"), consecutiveBlocks: 2, lastFingerprint: "start,merge" });
  });

  it("sanitizes the session id into a single file name and leaves no temp file", () => {
    const store = new MissionMarkerStore({ env: { XDG_STATE_HOME: temporary(), FLIGHT_RULES_HOME: temporary() } });
    store.write(marker("../../evil/session"));

    expect(readdirSync(store.folder())).toEqual(["claude-code-.._.._evil_session.json"]);
    expect(store.read("claude-code", "../../evil/session")?.sessionId).toBe("../../evil/session");
  });

  it("reads a corrupt or invalid file as no marker", () => {
    const store = new MissionMarkerStore({ env: { XDG_STATE_HOME: temporary(), FLIGHT_RULES_HOME: temporary() } });
    store.write(marker("s1"));
    writeFileSync(join(store.folder(), "claude-code-s1.json"), "{not json");
    expect(store.read("claude-code", "s1")).toBeUndefined();

    writeFileSync(join(store.folder(), "claude-code-s1.json"), JSON.stringify({ v: 2 }));
    expect(store.read("claude-code", "s1")).toBeUndefined();
  });

  it("leaves no partial file when a write fails", () => {
    const store = new MissionMarkerStore({ env: { XDG_STATE_HOME: temporary(), FLIGHT_RULES_HOME: temporary() } });
    store.write(marker("s1"));

    expect(() => store.write({ ...marker("s1"), scope: "bogus" as never })).toThrow();
    expect(readdirSync(store.folder())).toEqual(["claude-code-s1.json"]);
    expect(store.read("claude-code", "s1")).toEqual(marker("s1"));
  });

  describe("old XDG state location", () => {
    const legacy = (): { store: MissionMarkerStore; legacyFile: string } => {
      const xdg = temporary();
      const store = new MissionMarkerStore({ env: { XDG_STATE_HOME: xdg, FLIGHT_RULES_HOME: temporary() } });
      const legacyFolder = join(xdg, "flight-rules", "missions");
      mkdirSync(legacyFolder, { recursive: true });
      const legacyFile = join(legacyFolder, "claude-code-s1.json");
      writeFileSync(legacyFile, JSON.stringify(marker("s1")));
      return { store, legacyFile };
    };

    it("reads a marker that exists only there", () => {
      const { store } = legacy();
      expect(store.read("claude-code", "s1")).toEqual(marker("s1"));
    });

    it("moves it to the new location when it is next written", () => {
      const { store, legacyFile } = legacy();
      store.update("claude-code", "s1", { consecutiveBlocks: 1 });
      expect(existsSync(legacyFile)).toBe(false);
      expect(readdirSync(store.folder())).toEqual(["claude-code-s1.json"]);
      expect(store.read("claude-code", "s1")?.consecutiveBlocks).toBe(1);
    });

    it("is cleared along with the new location on remove", () => {
      const { store, legacyFile } = legacy();
      store.write(marker("s1"));
      writeFileSync(legacyFile, JSON.stringify(marker("s1")));
      store.remove("claude-code", "s1");
      expect(existsSync(legacyFile)).toBe(false);
      expect(store.read("claude-code", "s1")).toBeUndefined();
      expect(readdirSync(store.folder())).toEqual([]);
    });
  });
});
