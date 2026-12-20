import { beforeEach, describe, expect, it } from "vitest";
import type { ActingIdentity } from "../../github-app/acting-identity.schema.js";
import type { GitHubAppIdentity } from "../../github-app/github-app-identity/github-app-identity.js";
import type { ExecFileFn } from "../../pr/pull-request-host/exec-file.js";
import { WhoamiLoginUnreadableError } from "../identity-errors.js";
import { DefaultIdentityOperations } from "../identity-operations.js";

let calls: Array<{ file: string; args: readonly string[] }>;
let execFileFn: ExecFileFn;

const fakeGh = (reply: () => Promise<{ stdout: string; stderr: string }>): void => {
  execFileFn = async (file, args) => {
    calls.push({ file, args });
    return reply();
  };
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
  const [operation] = new DefaultIdentityOperations({ getIdentity: () => identity, cwd: "/work", execFileFn }).operations();
  if (operation === undefined) throw new Error("whoami is not registered");
  return operation;
};

beforeEach(() => {
  calls = [];
  fakeGh(async () => ({ stdout: "", stderr: "" }));
});

describe("whoami", () => {
  it("is a read, network and process operation at the whoami route", () => {
    const operation = whoami({ kind: "owner" });
    expect(operation.id).toBe("whoami");
    expect(operation.cli.path).toEqual(["whoami"]);
    expect(operation.effects).toEqual(["read", "network", "process"]);
  });

  it("reports the app login from the identity and its bot user id without calling gh", async () => {
    fakeGh(async () => {
      throw new Error("gh must not run");
    });
    const result = await whoami({ kind: "app", app: app(async () => 4242) }).handler({});
    expect(result).toEqual({ login: "acme-bot[bot]", kind: "app", id: 4242 });
    expect(calls).toEqual([]);
  });

  it("reads the owner's login and id from gh api user", async () => {
    fakeGh(async () => ({ stdout: '{"login":"octo","id":7}', stderr: "" }));
    await expect(whoami({ kind: "owner" }).handler({})).resolves.toEqual({ login: "octo", kind: "user", id: 7 });
    expect(calls).toEqual([{ file: "gh", args: ["api", "user", "--jq", "{login: .login, id: .id}"] }]);
  });

  it("fails rather than guessing when gh cannot answer", async () => {
    fakeGh(async () => {
      throw new Error("exit 1");
    });
    await expect(whoami({ kind: "owner" }).handler({})).rejects.toBeInstanceOf(WhoamiLoginUnreadableError);
  });

  it("fails when gh prints something that is not a login and id", async () => {
    fakeGh(async () => ({ stdout: "nonsense", stderr: "" }));
    await expect(whoami({ kind: "owner" }).handler({})).rejects.toBeInstanceOf(WhoamiLoginUnreadableError);
  });
});
