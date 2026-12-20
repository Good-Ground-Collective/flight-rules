import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigStore } from "../config-store.js";

describe("ConfigStore", () => {
  let root: string;
  let home: string;
  let project: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "fr-config-store-"));
    home = join(root, "home");
    project = join(root, "project");
    mkdirSync(join(home, ".claude"), { recursive: true });
    mkdirSync(join(project, ".claude"), { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const store = (env: Record<string, string | undefined> = {}): ConfigStore =>
    new ConfigStore({ cwd: project, home, env });

  const writeSettings = (path: string, options: Record<string, unknown>, key = "flight-rules@flight-rules"): void => {
    writeFileSync(path, JSON.stringify({ model: "opus", pluginConfigs: { [key]: { options } } }));
  };
  const userSettings = (): string => join(home, ".claude", "settings.json");
  const projectSettings = (): string => join(project, ".claude", "settings.json");
  const localSettings = (): string => join(project, ".claude", "settings.local.json");
  const configFile = (): string => join(project, ".claude", "flight-rules.local.md");

  const jiraShared = {
    tracker: "jira",
    jiraHost: "acme.atlassian.net",
    jiraEmail: "me@acme.com",
    jiraProject: "PROJ",
    inProgressStatus: "In Progress",
  };

  describe("repository clone settings", () => {
    it("stores owner/repo=path pairs as a map in a JSON-backed scope and splits at the first equals sign", () => {
      writeSettings(userSettings(), jiraShared);
      store().set("repositories", ["acme/widget=/code/widget", "acme/gadget=/code/a=b"], "local");
      expect(store().load().repositories).toEqual({ "acme/widget": "/code/widget", "acme/gadget": "/code/a=b" });
    });

    it("rejects an item without an equals sign and a key that is not owner/repo", () => {
      expect(() => store().set("repositories", ["acme/widget"], "local")).toThrow(/owner\/repo=path/);
      expect(() => store().set("repositories", ["widget=/code/widget"], "local")).toThrow(/Invalid value for repositories/);
    });

    it("merges maps per repository across layers, later layers winning", () => {
      writeSettings(userSettings(), {
        ...jiraShared,
        repositories: { "acme/widget": "/user/widget", "acme/gadget": "/user/gadget" },
      });
      writeSettings(projectSettings(), { repositories: { "acme/widget": "/project/widget" } });
      expect(store().load().repositories).toEqual({
        "acme/widget": "/project/widget",
        "acme/gadget": "/user/gadget",
      });
    });

    it("refuses to write the map into the markdown config file, and defaults a write elsewhere", () => {
      writeFileSync(configFile(), "---\ntracker: github\nrepo: acme/x\n---\n");
      expect(() => store().set("repositories", ["acme/widget=/code/widget"], "file")).toThrow(/user, project or local/);
      expect(readFileSync(configFile(), "utf-8")).toBe("---\ntracker: github\nrepo: acme/x\n---\n");
      expect(store().defaultScopeFor("repositories")).toBe("local");
    });

    it("stores repositoryRoots as a list", () => {
      writeSettings(userSettings(), jiraShared);
      store().set("repositoryRoots", ["~/Developer", "/work"], "user");
      expect(store().load().repositoryRoots).toEqual(["~/Developer", "/work"]);
    });
  });

  it("loads config from user settings alone", () => {
    writeSettings(userSettings(), jiraShared);
    const config = store().load();
    expect(config.tracker).toBe("jira");
    expect(config.inProgressStatus).toBe("In Progress");
  });

  it("merges key by key, with project over user, local over project, and the config file over all", () => {
    writeSettings(userSettings(), { ...jiraShared, repo: "acme/user" });
    writeSettings(projectSettings(), { repo: "acme/project", jiraProject: "TEAM" });
    writeSettings(localSettings(), { repo: "acme/local" });
    writeFileSync(configFile(), "---\ninReviewStatus: Review\n---\n");

    const report = store().report();
    expect(report.config).toMatchObject({
      jiraHost: "acme.atlassian.net",
      jiraProject: "TEAM",
      repo: "acme/local",
      inReviewStatus: "Review",
    });
    expect(report.sources["jiraHost"]?.scope).toBe("user");
    expect(report.sources["jiraProject"]?.scope).toBe("project");
    expect(report.sources["repo"]?.scope).toBe("local");
    expect(report.sources["inReviewStatus"]?.scope).toBe("file");
  });

  it("accepts a flight-rules plugin key from another marketplace", () => {
    writeSettings(userSettings(), jiraShared, "flight-rules@internal-mirror");
    expect(store().load().jiraProject).toBe("PROJ");
  });

  it("ignores other plugins' config", () => {
    writeSettings(userSettings(), jiraShared, "flight-rules-extras@market");
    expect(() => store().load()).toThrow("No flight-rules config found");
  });

  it("reads user settings from CLAUDE_CONFIG_DIR when set", () => {
    const relocated = join(root, "relocated");
    mkdirSync(relocated);
    writeSettings(join(relocated, "settings.json"), jiraShared);
    expect(store({ CLAUDE_CONFIG_DIR: relocated }).load().tracker).toBe("jira");
  });

  it("uses FLIGHT_RULES_CONFIG as the config file and fails when it is missing", () => {
    const elsewhere = join(root, "cfg.md");
    writeFileSync(elsewhere, "---\ntracker: github\nrepo: acme/elsewhere\n---\n");
    expect(store({ FLIGHT_RULES_CONFIG: elsewhere }).load().repo).toBe("acme/elsewhere");
    expect(() => store({ FLIGHT_RULES_CONFIG: join(root, "nope.md") }).load()).toThrow("does not exist");
  });

  it("names every place config can live when none is found", () => {
    expect(() => store().load()).toThrow(/settings\.json.*settings\.local\.json/);
  });

  it("reports invalid JSON in a settings file by path", () => {
    writeFileSync(userSettings(), "{ not json");
    expect(() => store().load()).toThrow(`${userSettings()} is not valid JSON`);
  });

  it("validates the merged config, not each layer", () => {
    writeSettings(userSettings(), { tracker: "jira", jiraHost: "acme.atlassian.net" });
    expect(() => store().load()).toThrow();
    writeSettings(localSettings(), { jiraEmail: "me@acme.com", jiraProject: "PROJ" });
    expect(store().load().jiraProject).toBe("PROJ");
  });

  describe("set", () => {
    it("accepts the GitHub App identity keys in user scope", () => {
      writeSettings(userSettings(), jiraShared);
      store().set("githubAppId", ["12345"], "user");
      store().set("githubAppSlug", ["dash"], "user");
      store().set("githubAppPrivateKeyPath", ["~/app.pem"], "user");
      store().set("coAuthorName", ["Pat", "Smith"], "user");
      store().set("coAuthorEmail", ["pat@example.com"], "user");
      expect(store().report().config).toMatchObject({
        githubAppId: 12345,
        githubAppSlug: "dash",
        githubAppPrivateKeyPath: "~/app.pem",
        coAuthorName: "Pat Smith",
        coAuthorEmail: "pat@example.com",
      });
    });

    it("refuses a malformed coAuthorEmail", () => {
      writeSettings(userSettings(), jiraShared);
      expect(() => store().set("coAuthorEmail", ["not-an-email"], "user")).toThrow(/coAuthorEmail/);
    });

    it("refuses githubAppPrivateKeyPath in project scope and writes nothing", () => {
      expect(() => store().set("githubAppPrivateKeyPath", ["/k.pem"], "project")).toThrow(
        /githubAppPrivateKeyPath.*project/,
      );
      expect(existsSync(projectSettings())).toBe(false);
    });

    it("refuses a githubAppPrivateKeyPath already present in project settings when loading", () => {
      writeSettings(userSettings(), jiraShared);
      writeSettings(projectSettings(), { githubAppPrivateKeyPath: "/k.pem" });
      expect(() => store().report()).toThrow(/githubAppPrivateKeyPath.*project/);
      expect(() => store().report()).toThrow(projectSettings());
      expect(() => store().inspect()).toThrow(/githubAppPrivateKeyPath.*project/);
    });

    it("writes into pluginConfigs and preserves the rest of the settings file", () => {
      writeSettings(userSettings(), jiraShared);
      store().set("inReviewStatus", ["Ready", "for", "Review"], "user");
      const written = JSON.parse(readFileSync(userSettings(), "utf-8")) as {
        model: string;
        pluginConfigs: Record<string, { options: Record<string, unknown> }>;
      };
      expect(written.model).toBe("opus");
      expect(written.pluginConfigs["flight-rules@flight-rules"]?.options).toMatchObject({
        jiraHost: "acme.atlassian.net",
        inReviewStatus: "Ready for Review",
      });
    });

    it("creates a missing settings file", () => {
      writeSettings(userSettings(), jiraShared);
      store().set("repo", ["acme/proj"], "local");
      expect(store().report().sources["repo"]?.scope).toBe("local");
    });

    it("keeps an existing non-default plugin key when writing", () => {
      writeSettings(userSettings(), jiraShared, "flight-rules@internal-mirror");
      store().set("repo", ["acme/proj"], "user");
      const written = JSON.parse(readFileSync(userSettings(), "utf-8")) as {
        pluginConfigs: Record<string, unknown>;
      };
      expect(Object.keys(written.pluginConfigs)).toEqual(["flight-rules@internal-mirror"]);
    });

    it("stores array keys as lists", () => {
      writeSettings(userSettings(), jiraShared);
      store().set("defaultLabels", ["platform", "agentic"], "user");
      expect(store().load().defaultLabels).toEqual(["platform", "agentic"]);
    });

    it("stores maxTicketsInFlight as a number and rejects zero and non-numbers", () => {
      writeSettings(userSettings(), jiraShared);
      store().set("maxTicketsInFlight", ["2"], "user");
      expect(store().load().maxTicketsInFlight).toBe(2);
      const written = JSON.parse(readFileSync(userSettings(), "utf-8")) as {
        pluginConfigs: Record<string, { options: Record<string, unknown> }>;
      };
      expect(written.pluginConfigs["flight-rules@flight-rules"]?.options["maxTicketsInFlight"]).toBe(2);
      expect(() => store().set("maxTicketsInFlight", ["0"], "user")).toThrow("Invalid value for maxTicketsInFlight");
      expect(() => store().set("maxTicketsInFlight", ["many"], "user")).toThrow("Invalid value for maxTicketsInFlight");
    });

    it("rewrites the config file frontmatter and keeps its body", () => {
      writeFileSync(configFile(), "---\ntracker: github\nrepo: acme/proj\n---\n\nNotes for humans.\n");
      store().set("defaultLabels", ["a", "b"], "file");
      const contents = readFileSync(configFile(), "utf-8");
      expect(contents).toContain("Notes for humans.");
      expect(store().load()).toMatchObject({ repo: "acme/proj", defaultLabels: ["a", "b"] });
    });

    it("rejects unknown keys and invalid values", () => {
      expect(() => store().set("jiraBoard", ["x"], "user")).toThrow('Unknown config key "jiraBoard"');
      expect(() => store().set("tracker", ["notion"], "user")).toThrow("Invalid value for tracker");
    });
  });

  describe("defaultScopeFor", () => {
    it("targets the scope that currently sets the key", () => {
      writeSettings(userSettings(), jiraShared);
      expect(store().defaultScopeFor("inProgressStatus")).toBe("user");
    });

    it("targets the config file for a new key when the file exists, else local", () => {
      writeSettings(userSettings(), jiraShared);
      expect(store().defaultScopeFor("repo")).toBe("local");
      writeFileSync(configFile(), "---\nrepo: acme/proj\n---\n");
      expect(store().defaultScopeFor("inReviewStatus")).toBe("file");
    });
  });

  it("reports a higher scope that shadows a write", () => {
    writeSettings(userSettings(), jiraShared);
    writeSettings(localSettings(), { inProgressStatus: "Doing" });
    expect(store().shadowingScope("inProgressStatus", "user")).toBe("local");
    expect(store().shadowingScope("inProgressStatus", "local")).toBeUndefined();
  });

  it("unsets a key from one scope", () => {
    writeSettings(userSettings(), jiraShared);
    writeSettings(localSettings(), { inProgressStatus: "Doing" });
    store().unset("inProgressStatus", "local");
    expect(store().load().inProgressStatus).toBe("In Progress");
  });
});
