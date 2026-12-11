import { Command } from "commander";
import { CloneLocationSchema } from "../../clone-locator/clone-locator.schema.js";
import { RegistryCommandOperationClient } from "../../../operations/command-operation-client.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";

/** `repository locate` tells a skill where a repository is cloned on this machine. */
export function createRepositoryCommand(registry: OperationRegistry): Command {
  const operations = new RegistryCommandOperationClient({ registry });
  const repository = new Command("repository").exitOverride();
  repository
    .command("locate")
    .description(
      "print where owner/repo is cloned locally as JSON: status found, missing or ambiguous, with the matching paths",
    )
    .argument("<repository>", "the repository as owner/repo")
    .exitOverride()
    .action(async (name: string) => {
      const location = await operations.invoke("repository-locate", { repository: name }, CloneLocationSchema);
      process.stdout.write(`${JSON.stringify(location)}\n`);
    });
  return repository;
}
