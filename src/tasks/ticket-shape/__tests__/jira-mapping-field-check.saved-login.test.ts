import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  renewedBody,
  send,
  startFakeSignInService,
  type FakeSignInService,
} from "../../../atlassian-sign-in/renewal/__tests__/fake-sign-in-service.js";
import { saveFileLogin } from "../../../atlassian-sign-in/renewal/__tests__/saved-jira-login.js";
import { FileJiraLoginStore } from "../../../atlassian-sign-in/jira-login/file-jira-login-store.js";
import type { Config } from "../../../shared/config.js";
import { ConfiguredJiraConnectionSource } from "../../jira-task-tracker/jira-connection/jira-connection-source.js";
import { JiraMappingFieldCheck, type JiraMappingFieldCheckProps } from "../jira-mapping-field-check.js";
import type { LoadedJiraMapping } from "../loaded-jira-mapping.js";

describe("JiraMappingFieldCheck with the saved login", () => {
  const jiraConfig: Config = {
    tracker: "jira",
    jiraHost: "acme.atlassian.net",
    jiraProject: "ZZZ",
    defaultLabels: [],
    rfcStorage: "local",
  };
  const mappings: LoadedJiraMapping[] = [
    { site: "acme.atlassian.net", project: "ZZZ", sections: {}, file: "/maps/config.json" },
  ];
  let home: string;
  let service: FakeSignInService;
  let queried: number;

  beforeEach(async () => {
    home = mkdtempSync(join(tmpdir(), "fr-fields-login-"));
    service = await startFakeSignInService();
    queried = 0;
  });
  afterEach(async () => {
    await service.close();
    rmSync(home, { recursive: true, force: true });
  });

  function inspect(props: Partial<JiraMappingFieldCheckProps> = {}) {
    const store = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "linux" });
    return new JiraMappingFieldCheck({
      env: {},
      jiraConnections: new ConfiguredJiraConnectionSource({ loginStore: store }),
      connect: () => ({
        request: async () => {
          queried += 1;
          return { issueTypes: [], total: 0 };
        },
      }),
      ...props,
    }).inspect({ config: jiraConfig, mappings });
  }

  it("does not use the login by default", async () => {
    await saveFileLogin(home);

    const checks = await new JiraMappingFieldCheck({ env: { FLIGHT_RULES_HOME: home } }).inspect({
      config: jiraConfig,
      mappings,
    });

    expect(checks).toMatchObject([{ detail: expect.stringContaining("no Jira credentials") }]);
  });

  it("queries the site under the login, after a renewal slower than its timer", async () => {
    await saveFileLogin(home, { service: service.address, minutesLeft: -1 });
    service.answer((response) => void setTimeout(() => send(response, 200, renewedBody(2)), 400));

    const checks = await inspect({ timeoutMs: 100 });

    expect(checks).toMatchObject([{ ok: true }]);
    expect(queried).toBeGreaterThan(0);
  });

  it("reports why an ended login gives no token, without querying the site", async () => {
    await saveFileLogin(home, { service: service.address, minutesLeft: -1 });
    service.answer((response) => send(response, 401, {}));

    const checks = await inspect();

    expect(checks).toMatchObject([
      {
        detail:
          "Mapping field check skipped: acme.atlassian.net could not be queried: The Jira login has ended. Sign in again with `flight-rules auth login jira`.",
      },
    ]);
    expect(queried).toBe(0);
    expect(service.requests).toHaveLength(1);
  });

  it("skips with the sites when the login does not cover the configured one", async () => {
    await saveFileLogin(home, { host: "other.atlassian.net" });

    const checks = await inspect();

    expect(checks).toMatchObject([
      { detail: expect.stringContaining("configured site acme.atlassian.net; it covers other.atlassian.net") },
    ]);
  });
});
