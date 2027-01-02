import type { CommandVersion } from "./command-version.js";
import {
  DefaultPluginVersionCheckPropsSchema,
  type DefaultPluginVersionCheckProps,
} from "./default-plugin-version-check.schema.js";
import type { InstalledPlugin } from "./installed-plugin.js";
import type { PluginVersionCheck, PluginVersionMismatch } from "./plugin-version-check.js";

export class DefaultPluginVersionCheck implements PluginVersionCheck {
  private readonly plugin: InstalledPlugin;
  private readonly command: CommandVersion;

  constructor(props: DefaultPluginVersionCheckProps) {
    const parsed = DefaultPluginVersionCheckPropsSchema.parse(props);
    this.plugin = parsed.plugin;
    this.command = parsed.command;
  }

  /** The command is only run when there is a plugin to compare it with. */
  async mismatch(): Promise<PluginVersionMismatch | undefined> {
    const installed = this.plugin.find();
    if (installed === undefined) return undefined;
    const command = await this.command.read();
    if (command === undefined || command === installed.version) return undefined;

    const commandIsOlder = command.localeCompare(installed.version, "en", { numeric: true }) < 0;
    return {
      detail: `the flight-rules command on PATH is ${command}, the installed plugin is ${installed.version}`,
      remedy: commandIsOlder
        ? `Update the flight-rules command on PATH to ${installed.version}, or point PATH at the installed plugin's bin directory.`
        : `Update the plugin with \`${installed.updateCommand}\`, then start a new session.`,
    };
  }
}
