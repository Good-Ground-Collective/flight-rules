import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NodeJiraTokenFileCheck } from "../node-jira-token-file-check.js";

describe("NodeJiraTokenFileCheck", () => {
  let root: string;
  let tokenFile: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "fr-jira-token-mode-"));
    tokenFile = join(root, "secret-path");
    writeFileSync(tokenFile, "secret-token\n");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it.each([0o600, 0o400])("passes a file with owner-only mode %i", async (mode) => {
    chmodSync(tokenFile, mode);

    const check = await new NodeJiraTokenFileCheck({ tokenFile }).inspect();

    expect(check).toMatchObject({ name: "jira:token-file-mode", ok: true, required: false });
  });

  it.each([
    ["group and others can read", 0o644, "644"],
    ["the group can write", 0o620, "620"],
    ["others can execute", 0o601, "601"],
  ])("advises against a file that %s, naming the variable and the mode", async (_, mode, shown) => {
    chmodSync(tokenFile, mode);

    const check = await new NodeJiraTokenFileCheck({ tokenFile }).inspect();

    expect(check).toMatchObject({ ok: false, required: false, code: "PERMISSION_DENIED" });
    expect(check.detail).toContain(`JIRA_OAUTH_TOKEN_FILE has mode ${shown}`);
    expect(check.remedy).toContain("chmod 600");
    expect(JSON.stringify(check)).not.toContain("secret");
  });

  it("reports a missing file without its path", async () => {
    const check = await new NodeJiraTokenFileCheck({ tokenFile: join(root, "secret-missing") }).inspect();

    expect(check).toMatchObject({ ok: false, required: false, code: "CONFIGURATION" });
    expect(check.detail).toContain("JIRA_OAUTH_TOKEN_FILE is missing or cannot be read");
    expect(JSON.stringify(check)).not.toContain("secret");
    expect(JSON.stringify(check)).not.toContain(root);
  });
});
