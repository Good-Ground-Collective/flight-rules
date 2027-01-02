import { spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";
import type { BrowserOpener } from "./browser-opener.js";
import { DesktopBrowserOpenerPropsSchema, type DesktopBrowserOpenerProps } from "./desktop-browser-opener.schema.js";

const linuxOpeners = ["xdg-open", "x-www-browser", "www-browser", "wslview"];

/**
 * Starts the desktop's opener on macOS and Linux, as a process of its own and without a shell.
 * Nothing is started over SSH, where a browser would open on the wrong computer, or on Linux
 * without a display.
 */
export class DesktopBrowserOpener implements BrowserOpener {
  private readonly env: Record<string, string | undefined>;
  private readonly platform: NodeJS.Platform;
  private readonly openPath: string;

  constructor(props: DesktopBrowserOpenerProps) {
    const parsed = DesktopBrowserOpenerPropsSchema.parse({ ...props, env: { ...props.env } });
    this.env = parsed.env;
    this.platform = parsed.platform;
    this.openPath = parsed.openPath;
  }

  open(address: string): boolean {
    const program = this.program();
    if (program === undefined) return false;

    try {
      const child = spawn(program, [address], { env: this.env, detached: true, stdio: "ignore" });
      child.on("error", () => undefined);
      child.unref();
      return true;
    } catch {
      return false;
    }
  }

  private program(): string | undefined {
    if (this.env["SSH_CONNECTION"]) return undefined;
    if (this.platform === "darwin") return this.openPath;
    if (this.platform !== "linux" || !(this.env["DISPLAY"] || this.env["WAYLAND_DISPLAY"])) return undefined;

    const folders = (this.env["PATH"] ?? "").split(delimiter).filter((folder) => folder !== "");
    return linuxOpeners
      .flatMap((name) => folders.map((folder) => join(folder, name)))
      .find((path) => this.runnable(path));
  }

  private runnable(path: string): boolean {
    try {
      accessSync(path, constants.X_OK);
      return statSync(path).isFile();
    } catch {
      return false;
    }
  }
}
