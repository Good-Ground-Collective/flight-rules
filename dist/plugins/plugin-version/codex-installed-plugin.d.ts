import { type CodexInstalledPluginProps } from "./codex-installed-plugin.schema.js";
import type { InstalledPlugin, InstalledRelease } from "./installed-plugin.js";
/**
 * Codex keeps each plugin in `plugins/cache/<marketplace>/<plugin>/<version>/` under its home folder, and can leave
 * old versions there. As Codex does, this takes a `local` folder (a development install) over any version, and
 * otherwise the highest version.
 */
export declare class CodexInstalledPlugin implements InstalledPlugin {
    private readonly env;
    constructor(props: CodexInstalledPluginProps);
    find(): InstalledRelease | undefined;
    private installs;
    private foldersIn;
}
