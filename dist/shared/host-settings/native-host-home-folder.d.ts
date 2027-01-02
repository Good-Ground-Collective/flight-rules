import type { HostHomeFolder } from "./host-home-folder.js";
import { type NativeHostHomeFolderProps } from "./native-host-home-folder.schema.js";
/** `$CLAUDE_CONFIG_DIR` or `~/.claude` for Claude Code; `$CODEX_HOME` or `~/.codex` for Codex. */
export declare class NativeHostHomeFolder implements HostHomeFolder {
    private readonly props;
    constructor(props: NativeHostHomeFolderProps);
    path(): string;
}
