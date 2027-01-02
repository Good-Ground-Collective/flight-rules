import type { BrowserOpener } from "./browser-opener.js";
import { type DesktopBrowserOpenerProps } from "./desktop-browser-opener.schema.js";
/**
 * Starts the desktop's opener on macOS and Linux, as a process of its own and without a shell.
 * Nothing is started over SSH, where a browser would open on the wrong computer, or on Linux
 * without a display.
 */
export declare class DesktopBrowserOpener implements BrowserOpener {
    private readonly env;
    private readonly platform;
    private readonly openPath;
    constructor(props: DesktopBrowserOpenerProps);
    open(address: string): boolean;
    private program;
    private runnable;
}
