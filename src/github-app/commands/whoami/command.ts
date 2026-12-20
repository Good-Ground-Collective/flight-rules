import { Command } from "commander";
import { z } from "zod";
import { RegistryCommandOperationClient } from "../../../operations/command-operation-client.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";

const WhoamiSchema = z.object({ login: z.string(), kind: z.enum(["app", "user"]), id: z.number() });

/** `whoami` prints the login, kind and id the next command would act as. */
export function createWhoamiCommand(registry: OperationRegistry): Command {
  const operations = new RegistryCommandOperationClient({ registry });
  return new Command("whoami")
    .description("print the login, kind (app or user) and id this command acts as, as JSON")
    .exitOverride()
    .action(async () => {
      const who = await operations.invoke("whoami", {}, WhoamiSchema);
      process.stdout.write(`${JSON.stringify(who)}\n`);
    });
}
