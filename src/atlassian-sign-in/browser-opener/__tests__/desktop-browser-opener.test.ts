import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DesktopBrowserOpener } from "../desktop-browser-opener.js";

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "browser-opener-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

const address = "https://example.com/start?a=1&b=$(touch nothing)";

const program = (name: string): string => {
  const path = join(directory, name);
  writeFileSync(path, `#!/bin/sh\nprintf '%s|%s' "$#" "$1" > "${path}.opened"\n`);
  chmodSync(path, 0o755);
  return path;
};

const opened = async (name: string): Promise<string> => {
  const file = join(directory, `${name}.opened`);
  await expect.poll(() => existsSync(file) && readFileSync(file, "utf8").length > 0).toBe(true);
  return readFileSync(file, "utf8");
};

const linux = (env: Record<string, string>): DesktopBrowserOpener =>
  new DesktopBrowserOpener({ platform: "linux", env: { PATH: directory, ...env } });

describe("opening the browser", () => {
  it.each(["DISPLAY", "WAYLAND_DISPLAY"])("gives the address alone to the first opener on Linux with %s", async (display) => {
    program("x-www-browser");
    program("wslview");

    expect(linux({ [display]: ":0" }).open(address)).toBe(true);
    expect(await opened("x-www-browser")).toBe(`1|${address}`);
    expect(existsSync(join(directory, "wslview.opened"))).toBe(false);
  });

  it("runs the macOS opener", async () => {
    const openPath = program("open");

    expect(new DesktopBrowserOpener({ platform: "darwin", env: {}, openPath }).open(address)).toBe(true);
    expect(await opened("open")).toBe(`1|${address}`);
  });

  it("opens nothing over SSH", () => {
    program("xdg-open");
    const openPath = program("open");
    const env = { SSH_CONNECTION: "10.0.0.1 1 10.0.0.2 22", DISPLAY: ":0" };

    expect(linux(env).open(address)).toBe(false);
    expect(new DesktopBrowserOpener({ platform: "darwin", env, openPath }).open(address)).toBe(false);
  });

  it("opens nothing on Linux without a display", () => {
    program("xdg-open");

    expect(linux({}).open(address)).toBe(false);
  });

  it("opens nothing on another system, or when Linux has no opener", () => {
    expect(linux({ DISPLAY: ":0" }).open(address)).toBe(false);
    program("xdg-open");
    expect(new DesktopBrowserOpener({ platform: "win32", env: { PATH: directory } }).open(address)).toBe(false);
  });

  it("does not throw when the opener cannot be run", async () => {
    const openPath = join(directory, "missing");

    expect(() => new DesktopBrowserOpener({ platform: "darwin", env: {}, openPath }).open(address)).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
});
