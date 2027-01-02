import { homedir } from "node:os";
import { join } from "node:path";
import type { HostHomeFolder } from "./host-home-folder.js";
import { NativeHostHomeFolderPropsSchema, type NativeHostHomeFolderProps } from "./native-host-home-folder.schema.js";

const folders = {
  claude: { override: "CLAUDE_CONFIG_DIR", name: ".claude" },
  codex: { override: "CODEX_HOME", name: ".codex" },
} as const;

/** `$CLAUDE_CONFIG_DIR` or `~/.claude` for Claude Code; `$CODEX_HOME` or `~/.codex` for Codex. */
export class NativeHostHomeFolder implements HostHomeFolder {
  private readonly props: ReturnType<typeof NativeHostHomeFolderPropsSchema.parse>;

  constructor(props: NativeHostHomeFolderProps) {
    this.props = NativeHostHomeFolderPropsSchema.parse(props);
  }

  path(): string {
    const { override, name } = folders[this.props.host];
    return this.props.env[override] || join(this.props.home ?? (this.props.env["HOME"] || homedir()), name);
  }
}
