import { describe, expect, it } from "vitest";
import { AccessibleResourcesSchema } from "../atlassian-site-directory.schema.js";

const id = "11111111-1111-4111-8111-111111111111";
const sitesWith = (...scopes: string[][]) =>
  AccessibleResourcesSchema.parse(scopes.map((each) => ({ id, url: "https://acme.atlassian.net", name: "acme", scopes: each })));

describe("Atlassian's list of resources", () => {
  it.each(["read:jira-work", "manage:jira-project", "read:issue:jira", "read:sprint:jira-software"])(
    "counts %s as a Jira scope",
    (scope) => {
      expect(sitesWith([scope])).toEqual([{ host: "acme.atlassian.net", cloudId: id, name: "acme", confluence: false }]);
    },
  );

  it.each(["read:servicedesk-request", "read:request:jira-service-management", "read:page:confluence"])(
    "does not count %s as a Jira scope",
    (scope) => {
      expect(sitesWith([scope])).toEqual([]);
    },
  );

  it.each(["read:confluence-content.all", "read:confluence-space.summary", "search:confluence"])(
    "names the site without Confluence for %s, which commands cannot use",
    (scope) => {
      expect(sitesWith(["read:jira-work"], [scope])).toMatchObject([{ confluence: false }]);
    },
  );

  it.each(["read:page:confluence", "write:attachment:confluence"])(
    "names a site once, with Confluence for %s",
    (scope) => {
      expect(sitesWith(["read:jira-work"], [scope])).toEqual([
        { host: "acme.atlassian.net", cloudId: id, name: "acme", confluence: true },
      ]);
    },
  );
});
