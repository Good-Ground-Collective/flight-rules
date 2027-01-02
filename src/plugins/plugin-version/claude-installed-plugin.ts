import { readFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { flightRulesPluginKey } from "../../shared/host-settings/flight-rules-plugin-key.js";
import { NativeHostHomeFolder } from "../../shared/host-settings/native-host-home-folder.js";
import {
  ClaudeInstalledPluginPropsSchema,
  ClaudeInstalledPluginsRecordSchema,
  ClaudeInstallScopeSchema,
  type ClaudeInstall,
  type ClaudeInstalledPluginProps,
} from "./claude-installed-plugin.schema.js";
import type { InstalledPlugin, InstalledRelease } from "./installed-plugin.js";
import { PlainVersionSchema } from "./plain-version.schema.js";

/**
 * The install that applies to the working directory: a user or managed install applies everywhere, a project or local
 * one inside its project. Where several apply, the scope that overrides wins, then the innermost project.
 */
export class ClaudeInstalledPlugin implements InstalledPlugin {
  private readonly cwd: string;
  private readonly env: Record<string, string | undefined>;

  constructor(props: ClaudeInstalledPluginProps) {
    const parsed = ClaudeInstalledPluginPropsSchema.parse(props);
    this.cwd = parsed.cwd;
    this.env = parsed.env;
  }

  find(): InstalledRelease | undefined {
    try {
      const applying = new Map(
        Object.entries(this.recordedPlugins()).flatMap(([key, installs]) => {
          const install = this.applyingInstall(installs);
          return install === undefined ? [] : [[key, install] as const];
        }),
      );

      const key = flightRulesPluginKey.choose([...applying.keys()]);
      const install = key === undefined ? undefined : applying.get(key);
      if (install === undefined) return undefined;
      const version = PlainVersionSchema.safeParse(install.version);
      if (!version.success) return undefined;

      const scope = install.scope === "user" ? "" : ` --scope ${install.scope}`;
      return { version: version.data, updateCommand: `claude plugin update ${key}${scope}` };
    } catch {
      return undefined;
    }
  }

  private recordedPlugins(): Record<string, ClaudeInstall[]> {
    const home = new NativeHostHomeFolder({ host: "claude", env: this.env }).path();
    const contents = readFileSync(join(home, "plugins", "installed_plugins.json"), "utf8");
    return ClaudeInstalledPluginsRecordSchema.parse(JSON.parse(contents)).plugins;
  }

  private applyingInstall(installs: ClaudeInstall[]): ClaudeInstall | undefined {
    const rank = (install: ClaudeInstall): number => ClaudeInstallScopeSchema.options.indexOf(install.scope);
    return installs
      .filter((install) => this.appliesHere(install))
      .sort((a, b) => rank(b) - rank(a) || (b.projectPath?.length ?? 0) - (a.projectPath?.length ?? 0))[0];
  }

  private appliesHere(install: ClaudeInstall): boolean {
    if (install.scope === "user" || install.scope === "managed") return true;
    if (install.projectPath === undefined) return false;
    const path = relative(install.projectPath, this.cwd);
    return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
  }
}
