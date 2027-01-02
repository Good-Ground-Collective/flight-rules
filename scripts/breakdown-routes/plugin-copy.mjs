import { copyFileSync, cpSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const builtPlugin = fileURLToPath(new URL("../../dist/claude", import.meta.url));

export const pluginVersion = (plugin) =>
  JSON.parse(readFileSync(join(plugin, ".claude-plugin/plugin.json"), "utf8")).version;

const renamedBundle = "./flight-rules-bundle.mjs";

const sibling = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));

/**
 * Copies the built plugin to `plugin` and puts the wrapper where its command
 * was, so that its commands and its MCP server reach `github` and no other host,
 * and each command is noted in `commandRecord`.
 */
export function copyPlugin({ plugin, github, home, commandRecord }) {
  cpSync(builtPlugin, plugin, { recursive: true });

  const command = join(plugin, "bin/flight-rules.mjs");
  renameSync(command, join(plugin, "bin", renamedBundle));
  copyFileSync(sibling("wrapper.mjs"), command);
  copyFileSync(sibling("operation-name.mjs"), join(plugin, "bin/operation-name.mjs"));
  writeFileSync(`${command}.json`, JSON.stringify({ github, home, commandRecord, bundle: renamedBundle }));
}
