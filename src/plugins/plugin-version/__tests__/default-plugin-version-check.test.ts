import { describe, expect, it, vi } from "vitest";
import { DefaultPluginVersionCheck } from "../default-plugin-version-check.js";

describe("DefaultPluginVersionCheck", () => {
  const installed = { version: "3.72.0", updateCommand: "update-the-plugin" };
  const check = (command: string | undefined, plugin: typeof installed | undefined = installed) =>
    new DefaultPluginVersionCheck({
      plugin: { find: () => plugin },
      command: { read: () => Promise.resolve(command) },
    }).mismatch();

  it("tells you to update the command when it is older", async () => {
    await expect(check("3.9.0")).resolves.toEqual({
      detail: "the flight-rules command on PATH is 3.9.0, the installed plugin is 3.72.0",
      remedy: "Update the flight-rules command on PATH to 3.72.0, or point PATH at the installed plugin's bin directory.",
    });
  });

  it("tells you to update the plugin when the command is newer", async () => {
    await expect(check("3.100.0")).resolves.toEqual({
      detail: "the flight-rules command on PATH is 3.100.0, the installed plugin is 3.72.0",
      remedy: "Update the plugin with `update-the-plugin`, then start a new session.",
    });
  });

  it("reports nothing when the versions match", async () => {
    await expect(check("3.72.0")).resolves.toBeUndefined();
  });

  it("reports nothing when the command gives no version", async () => {
    await expect(check(undefined)).resolves.toBeUndefined();
  });

  it("does not run the command when there is no plugin", async () => {
    const read = vi.fn(() => Promise.resolve("3.9.0"));

    const mismatch = new DefaultPluginVersionCheck({ plugin: { find: () => undefined }, command: { read } }).mismatch();

    await expect(mismatch).resolves.toBeUndefined();
    expect(read).not.toHaveBeenCalled();
  });
});
