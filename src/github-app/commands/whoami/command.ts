import { Command } from "commander";
import { RegistryCommandOperationClient } from "../../../operations/command-operation-client.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
import { WhoamiResultSchema } from "../../../operations/whoami-result.schema.js";

/** `whoami` prints the login, kind and id the next command would act as. */
export function createWhoamiCommand(registry: OperationRegistry): Command {
  const operations = new RegistryCommandOperationClient({ registry });
  return new Command("whoami")
    .description("print the login, kind (app or user) and id this command acts as, as JSON")
    .exitOverride()
    .action(async () => {
      const who = await operations.invoke("whoami", {}, WhoamiResultSchema);
      process.stdout.write(`${JSON.stringify(who)}\n`);
    });
}
