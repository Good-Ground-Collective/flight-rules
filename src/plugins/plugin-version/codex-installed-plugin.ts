import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { flightRulesPluginKey } from "../../shared/host-settings/flight-rules-plugin-key.js";
import { NativeHostHomeFolder } from "../../shared/host-settings/native-host-home-folder.js";
import { CodexInstalledPluginPropsSchema, type CodexInstalledPluginProps } from "./codex-installed-plugin.schema.js";
import type { InstalledPlugin, InstalledRelease } from "./installed-plugin.js";
import { PlainVersionSchema } from "./plain-version.schema.js";

/**
 * Codex keeps each plugin in `plugins/cache/<marketplace>/<plugin>/<version>/` under its home folder, and can leave
 * old versions there. As Codex does, this takes a `local` folder (a development install) over any version, and
 * otherwise the highest version.
 */
export class CodexInstalledPlugin implements InstalledPlugin {
  private readonly env: Record<string, string | undefined>;

  constructor(props: CodexInstalledPluginProps) {
    this.env = CodexInstalledPluginPropsSchema.parse(props).env;
  }

  find(): InstalledRelease | undefined {
    try {
      const installs = this.installs();
      const key = flightRulesPluginKey.choose([...installs.keys()]);
      const install = key === undefined ? undefined : installs.get(key);
      if (install === undefined || install.folders.includes("local")) return undefined;

      const version = install.folders
        .filter((folder) => PlainVersionSchema.safeParse(folder).success)
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
        .at(-1);
      if (version === undefined) return undefined;

      const updateCommand = `codex plugin marketplace upgrade ${install.marketplace} && codex plugin add ${key}`;
      return { version, updateCommand };
    } catch {
      return undefined;
    }
  }

  private installs(): Map<string, { marketplace: string; folders: string[] }> {
    const cache = join(new NativeHostHomeFolder({ host: "codex", env: this.env }).path(), "plugins", "cache");
    return new Map(
      this.foldersIn(cache).flatMap((marketplace) => {
        const folders = this.foldersIn(join(cache, marketplace, "flight-rules"));
        return folders.length === 0 ? [] : [[`flight-rules@${marketplace}`, { marketplace, folders }] as const];
      }),
    );
  }

  private foldersIn(path: string): string[] {
    if (!existsSync(path)) return [];
    return readdirSync(path, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  }
}
