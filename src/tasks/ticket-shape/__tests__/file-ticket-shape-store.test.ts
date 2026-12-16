import * as fs from "node:fs";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlightRulesHome } from "../../../shared/flight-rules-home/flight-rules-home.js";
import { FileTicketShapeStore } from "../file-ticket-shape-store.js";

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof fs>();
  return { ...actual, readdirSync: vi.fn(actual.readdirSync), readFileSync: vi.fn(actual.readFileSync) };
});

const site = "example.atlassian.net";

function mapping(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { site, project: "ABC", sections: { symptom: "customfield_10001" }, ...extra };
}

describe("FileTicketShapeStore", () => {
  let root: string;
  let store: FileTicketShapeStore;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "ticket-shape-"));
    store = new FileTicketShapeStore({ home: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: root } }) });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  function writeConfig(value: unknown): void {
    writeFileSync(join(root, "config.json"), typeof value === "string" ? value : JSON.stringify(value));
  }

  function writeDropIn(name: string, value: unknown): void {
    mkdirSync(join(root, "config.d"), { recursive: true });
    writeFileSync(join(root, "config.d", name), typeof value === "string" ? value : JSON.stringify(value));
  }

  it("loads nothing and reports nothing when the folder is missing or empty", () => {
    expect(store.load()).toEqual({ mappings: [], problems: [] });
    mkdirSync(join(root, "config.d"));
    expect(store.load()).toEqual({ mappings: [], problems: [] });
    expect(store.find({ site, project: "ABC" })).toBeUndefined();
  });

  it("loads config.json and config.d files, ignoring files that are not json", () => {
    writeConfig({ jira: [mapping()] });
    writeDropIn("a.json", { jira: [mapping({ project: "DEF" })] });
    writeDropIn("notes.txt", "not a mapping");

    const { mappings, problems } = store.load();

    expect(problems).toEqual([]);
    expect(mappings.map((loaded) => loaded.project)).toEqual(["ABC", "DEF"]);
  });

  it("reads config.d in file-name order after config.json, whatever order files were created in", () => {
    writeDropIn("20-second.json", { jira: [mapping({ project: "TWO" })] });
    writeDropIn("10-first.json", { jira: [mapping({ project: "ONE" })] });
    writeDropIn("B.json", { jira: [mapping({ project: "UPPER" })] });
    writeConfig({ jira: [mapping({ project: "BASE" })] });

    expect(store.load().mappings.map((loaded) => loaded.project)).toEqual(["BASE", "ONE", "TWO", "UPPER"]);
  });

  it("lets the later mapping win for the same site, project and issue type", () => {
    writeConfig({ jira: [mapping({ sections: { symptom: "customfield_10001" } })] });
    writeDropIn("10-override.json", { jira: [mapping({ sections: { symptom: "customfield_10002" } })] });

    expect(store.find({ site, project: "ABC", issueType: "Bug" })?.sections).toEqual({
      symptom: "customfield_10002",
    });
  });

  it("applies a mapping without issueTypes to every type and prefers one that lists the type", () => {
    writeConfig({
      jira: [
        mapping({ issueTypes: ["Bug", "10004"], sections: { symptom: "customfield_10003" } }),
        mapping({ sections: { symptom: "customfield_10001" } }),
      ],
    });

    expect(store.find({ site, project: "ABC", issueType: "Story" })?.sections.symptom).toBe("customfield_10001");
    expect(store.find({ site, project: "ABC" })?.sections.symptom).toBe("customfield_10001");
    expect(store.find({ site, project: "ABC", issueType: "bug" })?.sections.symptom).toBe("customfield_10003");
    expect(store.find({ site, project: "ABC", issueType: "10004" })?.sections.symptom).toBe("customfield_10003");
  });

  it("returns none for a different site or project, and for a type no mapping covers", () => {
    writeConfig({ jira: [mapping({ issueTypes: ["Bug"] })] });

    expect(store.find({ site: "other.atlassian.net", project: "ABC", issueType: "Bug" })).toBeUndefined();
    expect(store.find({ site, project: "XYZ", issueType: "Bug" })).toBeUndefined();
    expect(store.find({ site, project: "ABC", issueType: "Task" })).toBeUndefined();
  });

  it("matches the site by host name", () => {
    writeConfig({ jira: [mapping({ site: "https://Example.atlassian.net/" })] });

    expect(store.find({ site: "example.atlassian.net", project: "abc" })?.site).toBe(site);
    expect(store.find({ site: "https://example.atlassian.net/browse/ABC-1", project: "ABC" })).toBeDefined();
    expect(store.find({ site: "example.atlassian.net:443", project: "ABC" })).toBeDefined();
    expect(store.find({ site: "https://example.atlassian.net:8443/", project: "ABC" })).toBeDefined();
  });

  it("ignores a port written on the mapping's site", () => {
    writeConfig({ jira: [mapping({ site: "example.atlassian.net:8443" })] });

    expect(store.find({ site, project: "ABC" })?.site).toBe(site);
  });

  it("accepts a field id, a field name and an ordered label-to-field object", () => {
    const sections = {
      symptom: "customfield_10101",
      "steps-to-reproduce": "Steps",
      "expected-vs-actual": { Expected: "customfield_10103", Actual: "customfield_10104" },
      environment: { Product: "customfield_10105", Environment: "customfield_10106", "Date observed": "customfield_10107" },
    };
    writeConfig({ jira: [mapping({ format: "bug-report", sections })] });

    const found = store.find({ site, project: "ABC" });

    expect(found?.sections).toEqual(sections);
    expect(Object.keys(found?.sections.environment as object)).toEqual(["Product", "Environment", "Date observed"]);
  });

  it("reports malformed json naming the file and still loads the others", () => {
    writeConfig("{ not json");
    writeDropIn("10-good.json", { jira: [mapping()] });

    const { mappings, problems } = store.load();

    expect(mappings).toHaveLength(1);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.file).toBe(join(root, "config.json"));
    expect(problems[0]?.reason).toContain("not valid JSON");
  });

  it("reports a wrong shape with the path of the offending value", () => {
    writeConfig({ jira: [{ site, sections: { symptom: "customfield_10001" } }] });
    writeDropIn("10-extra.json", { jira: [], extra: true });
    writeDropIn("20-empty-labels.json", { jira: [mapping({ sections: { symptom: {} } })] });

    const { mappings, problems } = store.load();

    expect(mappings).toEqual([]);
    expect(problems.map((problem) => problem.file)).toEqual([
      join(root, "config.json"),
      join(root, "config.d", "10-extra.json"),
      join(root, "config.d", "20-empty-labels.json"),
    ]);
    expect(problems[0]?.reason).toContain("jira.0.project");
    expect(problems[2]?.reason).toContain("at least one entry");
  });

  it("reports an unknown section slug", () => {
    writeDropIn("10-typo.json", { jira: [mapping({ sections: { symptoms: "customfield_10001" } })] });

    const { mappings, problems } = store.load();

    expect(mappings).toEqual([]);
    expect(problems).toEqual([
      {
        file: join(root, "config.d", "10-typo.json"),
        reason: expect.stringContaining('unknown section slug "symptoms"'),
      },
    ]);
  });

  it("reports a section slug outside the mapping's format", () => {
    writeConfig({ jira: [mapping({ format: "layered-body", sections: { symptom: "customfield_10001" } })] });
    writeDropIn("10-bug.json", { jira: [mapping({ format: "bug-report", sections: { solution: "customfield_10002" } })] });

    const { problems } = store.load();

    expect(problems).toHaveLength(2);
    expect(problems[0]?.reason).toContain('"symptom" does not belong to the layered-body format');
    expect(problems[1]?.reason).toContain('"solution" does not belong to the bug-report format');
  });

  it("rejects an unknown format", () => {
    writeConfig({ jira: [mapping({ format: "essay" })] });

    expect(store.load().problems[0]?.reason).toContain("jira.0.format");
  });

  it("falls back to FLIGHT_RULES_HOME through the default home", () => {
    writeConfig({ jira: [mapping()] });
    vi.stubEnv("FLIGHT_RULES_HOME", root);

    expect(new FileTicketShapeStore().find({ site, project: "ABC" })).toBeDefined();
  });

  it("reports a sections object with no entries", () => {
    writeConfig({ jira: [mapping({ sections: {} })] });

    const { mappings, problems } = store.load();

    expect(mappings).toEqual([]);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.file).toBe(join(root, "config.json"));
    expect(problems[0]?.reason).toContain("at least one entry");
  });

  it("reports a config.json that is a directory and still loads config.d", () => {
    mkdirSync(join(root, "config.json"));
    writeDropIn("10-good.json", { jira: [mapping()] });

    const { mappings, problems } = store.load();

    expect(mappings).toHaveLength(1);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.file).toBe(join(root, "config.json"));
    expect(problems[0]?.reason).toContain("cannot read file");
  });

  it("reports a config.d that is a regular file and still loads config.json", () => {
    writeConfig({ jira: [mapping()] });
    writeFileSync(join(root, "config.d"), "not a directory");

    const { mappings, problems } = store.load();

    expect(mappings).toHaveLength(1);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.file).toBe(join(root, "config.d"));
    expect(problems[0]?.reason).toContain("cannot list directory");
  });

  describe("symbolic links in config.d", () => {
    it("loads a link to a regular file, in file-name order, with the link as the file", () => {
      mkdirSync(join(root, "elsewhere"));
      writeFileSync(join(root, "elsewhere", "real.json"), JSON.stringify({ jira: [mapping({ project: "LINK" })] }));
      writeDropIn("10-first.json", { jira: [mapping({ project: "ONE" })] });
      symlinkSync(join(root, "elsewhere", "real.json"), join(root, "config.d", "20-link.json"));
      writeDropIn("30-last.json", { jira: [mapping({ project: "THREE" })] });

      const { mappings, problems } = store.load();

      expect(problems).toEqual([]);
      expect(mappings.map((loaded) => loaded.project)).toEqual(["ONE", "LINK", "THREE"]);
      expect(mappings[1]?.file).toBe(join(root, "config.d", "20-link.json"));
    });

    it("reports a dangling link once, naming the link", () => {
      mkdirSync(join(root, "config.d"));
      symlinkSync(join(root, "missing.json"), join(root, "config.d", "10-dangling.json"));

      const { mappings, problems } = store.load();

      expect(mappings).toEqual([]);
      expect(problems).toHaveLength(1);
      expect(problems[0]?.file).toBe(join(root, "config.d", "10-dangling.json"));
      expect(problems[0]?.reason).toContain("broken symbolic link");
    });

    it("reports a link to a directory, naming the link", () => {
      mkdirSync(join(root, "config.d"));
      mkdirSync(join(root, "a-folder"));
      symlinkSync(join(root, "a-folder"), join(root, "config.d", "10-folder.json"));

      const { problems } = store.load();

      expect(problems).toHaveLength(1);
      expect(problems[0]?.file).toBe(join(root, "config.d", "10-folder.json"));
      expect(problems[0]?.reason).toContain("cannot read file");
    });
  });

  describe("caching", () => {
    const readsUnder = (directory: string, calls: unknown[][]): number =>
      calls.filter(([path]) => String(path).startsWith(directory)).length;

    it("reads the folder once per instance however often it is asked", () => {
      writeConfig({ jira: [mapping()] });
      writeDropIn("10-a.json", { jira: [mapping({ project: "DEF" })] });
      vi.mocked(fs.readdirSync).mockClear();
      vi.mocked(fs.readFileSync).mockClear();

      store.find({ site, project: "ABC" });
      store.find({ site, project: "DEF" });
      store.load();

      expect(readsUnder(join(root, "config.d"), vi.mocked(fs.readdirSync).mock.calls)).toBe(1);
      expect(readsUnder(join(root, "config.json"), vi.mocked(fs.readFileSync).mock.calls)).toBe(1);
      expect(readsUnder(join(root, "config.d", "10-a.json"), vi.mocked(fs.readFileSync).mock.calls)).toBe(1);
    });

    it("does not see edits made after the first load, but a new instance does", () => {
      writeConfig({ jira: [mapping({ sections: { symptom: "customfield_10001" } })] });
      expect(store.find({ site, project: "ABC" })?.sections.symptom).toBe("customfield_10001");

      writeConfig({ jira: [mapping({ sections: { symptom: "customfield_10002" } })] });

      expect(store.find({ site, project: "ABC" })?.sections.symptom).toBe("customfield_10001");
      const fresh = new FileTicketShapeStore({ home: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: root } }) });
      expect(fresh.find({ site, project: "ABC" })?.sections.symptom).toBe("customfield_10002");
    });
  });
});
