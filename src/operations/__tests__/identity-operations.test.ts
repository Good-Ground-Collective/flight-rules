import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ActingIdentity } from "../../github-app/acting-identity.schema.js";
import type { GitHubAppIdentity } from "../../github-app/github-app-identity/github-app-identity.js";
import { WhoamiLoginUnreadableError } from "../identity-errors.js";
import { DefaultIdentityOperations } from "../identity-operations.js";

let dir: string;
let env: Record<string, string | undefined>;

const fakeGh = (script: string): void => {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  const path = join(bin, "gh");
  writeFileSync(path, `#!/bin/sh\n${script}\n`);
  chmodSync(path, 0o755);
  env = { PATH: `${bin}:${process.env.PATH ?? ""}` };
};

const app = (botUserId: () => Promise<number>): GitHubAppIdentity => ({
  login: "acme-bot[bot]",
  installationToken: async () => "unused",
  evict: () => undefined,
  botUserId,
  commitIdentity: async () => ({ name: "n", email: "e" }),
  coAuthor: () => undefined,
});

const whoami = (identity: ActingIdentity) => {
  const [operation] = new DefaultIdentityOperations({ getIdentity: () => identity, cwd: dir, env }).operations();
  if (operation === undefined) throw new Error("whoami is not registered");
  return operation;
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fr-whoami-"));
  env = {};
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("whoami", () => {
  it("is a read, network and process operation at the whoami route", () => {
    const operation = whoami({ kind: "owner" });
    expect(operation.id).toBe("whoami");
    expect(operation.cli.path).toEqual(["whoami"]);
    expect(operation.effects).toEqual(["read", "network", "process"]);
  });

  it("reports the app login from the identity and its bot user id without calling gh", async () => {
    fakeGh("exit 9");
    const result = await whoami({ kind: "app", app: app(async () => 4242) }).handler({});
    expect(result).toEqual({ login: "acme-bot[bot]", kind: "app", id: 4242 });
  });

  it("reads the owner's login and id from gh api user with the launch environment", async () => {
    fakeGh('printf \'{"login":"%s","id":7}\' "$FR_WHO"');
    env["FR_WHO"] = "octo";
    await expect(whoami({ kind: "owner" }).handler({})).resolves.toEqual({ login: "octo", kind: "user", id: 7 });
  });

  it("fails rather than guessing when gh cannot answer", async () => {
    fakeGh("exit 1");
    await expect(whoami({ kind: "owner" }).handler({})).rejects.toBeInstanceOf(WhoamiLoginUnreadableError);
  });

  it("fails when gh prints something that is not a login and id", async () => {
    fakeGh("printf nonsense");
    await expect(whoami({ kind: "owner" }).handler({})).rejects.toBeInstanceOf(WhoamiLoginUnreadableError);
  });
});
