import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import type { ActingIdentity } from "../github-app/acting-identity.schema.js";
import { WhoamiLoginUnreadableError } from "./identity-errors.js";
import type { ExecFileFn } from "../pr/pull-request-host/exec-file.js";
import type { OperationDescriptor } from "./operation-registry.js";

const propsSchema = z.strictObject({
  getIdentity: z
    .custom<() => ActingIdentity>((value) => typeof value === "function")
    .describe("The acting identity for this run, with any --as override already applied."),
  cwd: z.string().min(1),
  env: z.record(z.string(), z.string().optional()).optional().describe("The owner's environment, handed to gh unchanged; defaults to this process's."),
  execFileFn: z
    .custom<ExecFileFn>((value) => typeof value === "function")
    .optional()
    .describe("Runs gh; defaults to execFile bound to cwd and env."),
});
const whoamiInput = z.strictObject({});
const whoamiOutput = z.strictObject({
  login: z.string().min(1),
  kind: z.enum(["app", "user"]),
  id: z.number().int().positive(),
});
const ownerUserSchema = z.object({ login: z.string().min(1), id: z.number().int().positive() });
const runExecFile = promisify(execFile);

export interface IdentityOperations {
  operations(): OperationDescriptor[];
}

/** Tells a skill which login its commands are running as. */
export class DefaultIdentityOperations implements IdentityOperations {
  private readonly getIdentity: () => ActingIdentity;
  private readonly execFileFn: ExecFileFn;

  constructor(props: z.input<typeof propsSchema>) {
    const parsed = propsSchema.parse(props);
    this.getIdentity = parsed.getIdentity;
    this.execFileFn =
      parsed.execFileFn ??
      ((file, args) =>
        runExecFile(file, [...args], {
          cwd: parsed.cwd,
          ...(parsed.env === undefined ? {} : { env: parsed.env }),
        }));
  }

  operations(): OperationDescriptor[] {
    return [
      {
        id: "whoami",
        description: "Print the login, kind and id this command is acting as.",
        effects: ["read", "network", "process"],
        cli: { path: ["whoami"], aliases: [] },
        inputSchema: whoamiInput,
        outputSchema: whoamiOutput,
        handler: () => this.whoami(),
      },
    ];
  }

  private async whoami(): Promise<z.output<typeof whoamiOutput>> {
    const identity = this.getIdentity();
    if (identity.kind === "app") {
      return { login: identity.app.login, kind: "app", id: await identity.app.botUserId() };
    }
    return { ...(await this.readOwner()), kind: "user" };
  }

  private async readOwner(): Promise<z.output<typeof ownerUserSchema>> {
    let stdout: string;
    try {
      ({ stdout } = await this.execFileFn("gh", ["api", "user", "--jq", "{login: .login, id: .id}"]));
    } catch (cause) {
      throw new WhoamiLoginUnreadableError({ reason: "gh api user failed", cause });
    }

    const parsed = z
      .string()
      .transform((text, ctx) => {
        try {
          return JSON.parse(text);
        } catch {
          ctx.issues.push({ code: "custom", message: "not JSON", input: text });
          return z.NEVER;
        }
      })
      .pipe(ownerUserSchema)
      .safeParse(stdout);
    if (!parsed.success) throw new WhoamiLoginUnreadableError({ reason: "gh api user returned no login and id" });
    return parsed.data;
  }
}
