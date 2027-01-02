import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { JiraApiError } from "../../jira-task-tracker/jira-api-error.js";
import type { Config } from "../../../shared/config.js";
import { JiraMappingFieldCheck } from "../jira-mapping-field-check.js";
import type { JiraRequester } from "../jira-requester.js";
import type { LoadedJiraMapping } from "../loaded-jira-mapping.js";

const jiraConfig: Config = {
  tracker: "jira",
  jiraHost: "tracker.example.test",
  jiraEmail: "someone@example.test",
  jiraProject: "ZZZ",
  defaultLabels: [],
  rfcStorage: "local",
};

const credentials = { JIRA_TOKEN: "made-up-token" };

class FakeJira implements JiraRequester {
  readonly paths: string[] = [];

  private readonly fields: unknown[];
  private readonly onProject: Record<string, unknown[]>;
  private readonly failure: Error | undefined;
  private readonly failPaths: Record<string, Error>;

  constructor(props: {
    fields: unknown[];
    onProject: Record<string, unknown[]>;
    failure?: Error;
    failPaths?: Record<string, Error>;
  }) {
    this.failPaths = props.failPaths ?? {};
    this.fields = props.fields;
    this.onProject = props.onProject;
    this.failure = props.failure;
  }

  async request(_method: string, path: string): Promise<unknown> {
    this.paths.push(path);
    if (this.failure !== undefined) throw this.failure;
    const failing = this.failPaths[path];
    if (failing !== undefined) throw failing;
    if (path === "/field") return this.fields;
    if (path === "/issue/createmeta/ZZZ/issuetypes") {
      return { issueTypes: [{ id: "9001", name: "Defect" }, { id: "9002", name: "Chore" }], total: 2 };
    }
    const type = path.split("/").at(-1) ?? "";
    if (path.startsWith("/issue/createmeta/QQQ/")) {
      return path.endsWith("/issuetypes")
        ? { issueTypes: [{ id: "9001", name: "Defect" }], total: 1 }
        : { fields: [], total: 0 };
    }
    return { fields: this.onProject[type] ?? [], total: (this.onProject[type] ?? []).length };
  }
}

const text = { type: "string" };
const globalFields = [
  { id: "customfield_90001", name: "Symptom", schema: text },
  { id: "customfield_90002", name: "Impact", schema: text },
  { id: "customfield_90003", name: "Impact", schema: text },
  { id: "customfield_90004", name: "Linked", schema: { type: "issuelink" } },
  { id: "customfield_90005", name: "Retired", schema: text },
  { id: "customfield_90006", name: "Tags", schema: { type: "array", items: "option" } },
];
const projectFields = [
  { fieldId: "customfield_90001", name: "Symptom", schema: text },
  { fieldId: "customfield_90002", name: "Impact", schema: text },
  { fieldId: "customfield_90003", name: "Impact", schema: text },
  { fieldId: "customfield_90004", name: "Linked", schema: { type: "issuelink" } },
  { fieldId: "customfield_90006", name: "Tags", schema: { type: "array", items: "option" } },
];

function mapping(
  sections: LoadedJiraMapping["sections"],
  extra: Partial<LoadedJiraMapping> = {},
): LoadedJiraMapping {
  return { site: "tracker.example.test", project: "ZZZ", sections, file: "/home/maps/config.json", ...extra };
}

function checker(jira: JiraRequester, env: Record<string, string | undefined> = credentials) {
  return new JiraMappingFieldCheck({ env, connect: () => jira });
}

describe("JiraMappingFieldCheck", () => {
  it("reports missing, ambiguous and unsupported fields with file, project, section and field", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields } });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [
        mapping({
          symptom: "customfield_90001",
          impact: "Impact",
          "root-cause": "Linked",
          "steps-to-reproduce": "Retired",
          "expected-behavior": { Tags: "Tags", Nope: "No such field" },
        }),
      ],
    });

    const details = checks.map((check) => check.detail);
    expect(checks.every((check) => check.ok === false && check.required === false)).toBe(true);
    expect(checks).toHaveLength(4);
    expect(details[0]).toContain(
      '/home/maps/config.json: project ZZZ, section impact: field "Impact" is ambiguous: the name matches customfield_90002, customfield_90003',
    );
    expect(details[1]).toContain('section root-cause: field "Linked" is unsupported: type issuelink');
    expect(details[3]).toContain('section expected-behavior (Nope): field "No such field" is missing');
    expect(details.join("\n")).toContain('section steps-to-reproduce: field "Retired" is missing: Jira has it but project ZZZ does not offer it');
  });

  it("checks mapped fields under an OAuth sign-in, matching mappings by site", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields } });
    const env = { JIRA_OAUTH_TOKEN: "made-up-token", JIRA_CLOUD_ID: "11111111-2222-4333-8444-555555555555" };
    const checks = await checker(jira, env).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" })],
    });

    expect(checks).toMatchObject([{ ok: true, detail: "1 mapped field found in Jira" }]);
  });

  it("reports a field no Jira field has, naming the label of a label-to-field entry", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields } });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ "expected-behavior": { Nope: "No such field" } })],
    });

    expect(checks).toHaveLength(1);
    expect(checks[0]?.detail).toContain('section expected-behavior (Nope): field "No such field" is missing: no Jira field has that id or name');
  });

  it("narrows an ambiguous name to the one field the project offers", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: {
      "9001": projectFields.filter((field) => field.fieldId !== "customfield_90003"),
    } });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ impact: "impact" })],
    });

    expect(checks).toEqual([expect.objectContaining({ ok: true, required: false })]);
  });

  it("reports a field found only on an issue type the mapping does not cover", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: { "9001": [], "9002": projectFields } });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" }, { issueTypes: ["defect"] })],
    });

    expect(checks).toHaveLength(1);
    expect(checks[0]?.detail).toContain("does not offer it");
  });

  it("reports an issue type the project does not have", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields } });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" }, { issueTypes: ["Defect", "Gizmo"] })],
    });

    expect(checks.map((check) => check.detail)).toEqual([
      "/home/maps/config.json: project ZZZ, issue type \"Gizmo\" does not exist in project ZZZ",
    ]);
  });

  it("lists mappings for another site as not checked and does not query for them", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: {} });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" }, { site: "other.example.test", project: "QQQ" })],
    });

    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ ok: true, required: false });
    expect(checks[0]?.detail).toContain("project QQQ on other.example.test not checked");
    expect(jira.paths).toEqual([]);
  });

  it("skips with the missing credential named when there is no token", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: {} });
    const checks = await checker(jira, {}).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" })],
    });

    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ ok: false, required: false });
    expect(checks[0]?.detail).toContain("skipped: no Jira credentials: set JIRA_TOKEN");
    expect(jira.paths).toEqual([]);
  });

  it("skips with the reason when the site cannot be reached", async () => {
    const jira = new FakeJira({ fields: [], onProject: {}, failure: new Error("getaddrinfo ENOTFOUND tracker.example.test") });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" })],
    });

    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ ok: false, required: false });
    expect(checks[0]?.detail).toContain("skipped: tracker.example.test could not be queried: getaddrinfo ENOTFOUND");
  });

  it("adds nothing with no mappings, or when the tracker is not Jira", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: {} });
    expect(await checker(jira).inspect({ config: jiraConfig, mappings: [] })).toEqual([]);
    expect(
      await checker(jira).inspect({
        config: { ...jiraConfig, tracker: "github", repo: "acme/proj" },
        mappings: [mapping({ symptom: "customfield_90001" })],
      }),
    ).toEqual([]);
  });

  it("confirms the count when every mapped field is found", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields } });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001", impact: { Tags: "customfield_90006" } })],
    });

    expect(checks).toEqual([
      { name: "ticket-shape-fields", ok: true, required: false, detail: "2 mapped fields found in Jira" },
    ]);
  });

  it("reports a project Jira refuses to read and still checks the other mappings", async () => {
    const jira = new FakeJira({
      fields: globalFields,
      onProject: { "9001": projectFields },
      failPaths: { "/issue/createmeta/QQQ/issuetypes": new JiraApiError(404, ["No project could be found"], {}) },
    });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [
        mapping({ symptom: "customfield_90001" }, { project: "QQQ", file: "/home/maps/other.json" }),
        mapping({ symptom: "Nope" }),
      ],
    });

    expect(checks.every((check) => check.ok === false && check.required === false)).toBe(true);
    expect(checks.map((check) => check.detail)).toEqual([
      "/home/maps/other.json: project QQQ, Jira answered 404 reading project QQQ: No project could be found",
      '/home/maps/config.json: project ZZZ, section symptom: field "Nope" is missing: no Jira field has that id or name',
    ]);
  });

  it("reports a 403 reading the project and still checks the other mappings", async () => {
    const jira = new FakeJira({
      fields: globalFields,
      onProject: { "9001": projectFields },
      failPaths: { "/issue/createmeta/QQQ/issuetypes": new JiraApiError(403, ["No permission"], {}) },
    });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [
        mapping({ symptom: "customfield_90001" }, { project: "QQQ", file: "/home/maps/other.json" }),
        mapping({ symptom: "Nope" }),
      ],
    });

    expect(checks.map((check) => check.detail)).toEqual([
      "/home/maps/other.json: project QQQ, Jira answered 403 reading project QQQ: No permission",
      '/home/maps/config.json: project ZZZ, section symptom: field "Nope" is missing: no Jira field has that id or name',
    ]);
  });

  it.each([429, 503])("skips once on a %i instead of reporting per mapping", async (status) => {
    const jira = new FakeJira({
      fields: globalFields,
      onProject: { "9001": projectFields },
      failPaths: { "/issue/createmeta/ZZZ/issuetypes": new JiraApiError(status, ["Try later"], {}) },
    });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" }), mapping({ symptom: "Tags" }, { file: "/home/maps/two.json" })],
    });

    expect(checks).toHaveLength(1);
    expect(checks[0]?.detail).toContain("skipped: tracker.example.test could not be queried: Try later");
  });

  it("reads each createmeta path once for mappings of the same project", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields } });
    await checker(jira).inspect({
      config: jiraConfig,
      mappings: [
        mapping({ symptom: "customfield_90001" }, { issueTypes: ["Defect"] }),
        mapping({ symptom: "Tags" }, { issueTypes: ["Defect"], file: "/home/maps/two.json" }),
      ],
    });

    expect(jira.paths.filter((path) => path === "/issue/createmeta/ZZZ/issuetypes")).toHaveLength(1);
    expect(jira.paths.filter((path) => path === "/issue/createmeta/ZZZ/issuetypes/9001")).toHaveLength(1);
  });

  it("skips the whole check on a 401", async () => {
    const jira = new FakeJira({
      fields: globalFields,
      onProject: {},
      failPaths: { "/issue/createmeta/ZZZ/issuetypes": new JiraApiError(401, ["Unauthorized"], {}) },
    });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" })],
    });

    expect(checks).toHaveLength(1);
    expect(checks[0]?.detail).toContain("skipped: tracker.example.test could not be queried: Unauthorized");
  });

  it("hides a token read from a file, before and after it is renewed, when Jira repeats it", async () => {
    const tokenFile = join(mkdtempSync(join(tmpdir(), "fr-mapping-token-")), "token");
    onTestFinished(() => rmSync(dirname(tokenFile), { recursive: true, force: true }));
    writeFileSync(tokenFile, "made-up-first\n");
    const echoing: JiraRequester = {
      request: () => {
        writeFileSync(tokenFile, "made-up-second\n");
        return Promise.reject(new JiraApiError(400, ["refused made-up-first and made-up-second"], {}));
      },
    };
    const env = { JIRA_OAUTH_TOKEN_FILE: tokenFile, JIRA_CLOUD_ID: "11111111-2222-4333-8444-555555555555" };
    const checks = await checker(echoing, env).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" })],
    });

    expect(checks[0]?.detail).toContain("could not be queried: refused [REDACTED] and [REDACTED]");
  });

  it.each([
    ["an OAuth sign-in", { JIRA_OAUTH_TOKEN: "made-up-token", JIRA_CLOUD_ID: "11111111-2222-4333-8444-555555555555" }, /expired.*scope/],
    ["an API token sign-in", credentials, /Set the Jira credentials/],
  ])("advises on a 401 under %s", async (_, env: Record<string, string>, advice) => {
    const jira = new FakeJira({ fields: [], onProject: {}, failure: new JiraApiError(401, ["Unauthorized"], {}) });
    const checks = await checker(jira, env).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" })],
    });

    expect(checks[0]?.remedy).toMatch(advice);
  });

  it("skips with the reason when Jira does not answer in time", async () => {
    const never: JiraRequester = { request: () => new Promise<unknown>(() => undefined) };
    const checks = await new JiraMappingFieldCheck({
      env: credentials,
      timeoutMs: 20,
      connect: () => never,
    }).inspect({ config: jiraConfig, mappings: [mapping({ symptom: "customfield_90001" })] });

    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ ok: false, required: false });
    expect(checks[0]?.detail).toContain("skipped: tracker.example.test did not answer within 20 ms");
  });

  it("passes the shared deadline signal to every request", async () => {
    const signals: Array<AbortSignal | undefined> = [];
    const inner = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields } });
    const spy: JiraRequester = {
      request: (method, path, body, params, signal) => {
        signals.push(signal);
        return inner.request(method, path);
      },
    };
    await checker(spy).inspect({ config: jiraConfig, mappings: [mapping({ symptom: "customfield_90001" })] });

    expect(signals.length).toBeGreaterThan(2);
    expect(signals.every((signal) => signal instanceof AbortSignal && signal === signals[0])).toBe(true);
  });

  it("reports a field missing when any listed issue type lacks it, naming the types", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields, "9002": [] } });
    const checks = await checker(jira).inspect({
      config: jiraConfig,
      mappings: [mapping({ symptom: "customfield_90001" }, { issueTypes: ["Defect", "Chore"] })],
    });

    expect(checks).toHaveLength(1);
    expect(checks[0]?.detail).toContain(
      'field "customfield_90001" is missing: issue type Chore in project ZZZ does not offer it',
    );
  });

  it("passes a field offered by every listed issue type, and by any type when none are listed", async () => {
    const jira = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields, "9002": projectFields } });
    expect(
      await checker(jira).inspect({
        config: jiraConfig,
        mappings: [mapping({ symptom: "customfield_90001" }, { issueTypes: ["Defect", "Chore"] })],
      }),
    ).toEqual([expect.objectContaining({ ok: true })]);

    const partial = new FakeJira({ fields: globalFields, onProject: { "9001": projectFields, "9002": [] } });
    expect(
      await checker(partial).inspect({ config: jiraConfig, mappings: [mapping({ symptom: "customfield_90001" })] }),
    ).toEqual([expect.objectContaining({ ok: true })]);
  });

  describe("unusual Jira responses", () => {
    const skipsFor = async (jira: FakeJira) => {
      const checks = await checker(jira).inspect({ config: jiraConfig, mappings: [mapping({ symptom: "customfield_90001" })] });
      return checks.map((check) => check.detail);
    };
    const onlySymptom = { fieldId: "customfield_90001", name: "Symptom", schema: text };

    it("skips when a site field has a schema without a type", async () => {
      const jira = new FakeJira({ fields: [{ id: "customfield_90009", name: "Odd", schema: {} }], onProject: { "9001": [onlySymptom] } });

      expect((await skipsFor(jira))[0]).toContain("skipped: tracker.example.test could not be queried");
    });

    it("skips when a create field has a malformed schema", async () => {
      const jira = new FakeJira({
        fields: [{ id: "customfield_90001", name: "Symptom", schema: text }],
        onProject: { "9001": [{ ...onlySymptom, schema: {} }] },
      });

      expect((await skipsFor(jira))[0]).toContain("skipped: tracker.example.test could not be queried");
    });

    it("does not read required or hasDefaultValue on create fields", async () => {
      const jira = new FakeJira({
        fields: [{ id: "customfield_90001", name: "Symptom", schema: text }],
        onProject: { "9001": [{ ...onlySymptom, required: "yes", hasDefaultValue: 4 }] },
      });

      expect(await skipsFor(jira)).toEqual(["1 mapped field found in Jira"]);
    });
  });
});
