import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NativeHostHomeFolder } from "../native-host-home-folder.js";

describe("NativeHostHomeFolder", () => {
  describe.each([
    { host: "claude", override: "CLAUDE_CONFIG_DIR", name: ".claude" },
    { host: "codex", override: "CODEX_HOME", name: ".codex" },
  ] as const)("for $host", ({ host, override, name }) => {
    const home = join("/users", "ada");

    it(`uses ${name} under the home directory when ${override} is unset`, () => {
      expect(new NativeHostHomeFolder({ host, env: { HOME: home } }).path()).toBe(join(home, name));
    });

    it(`uses ${name} under the home directory when ${override} is empty`, () => {
      expect(new NativeHostHomeFolder({ host, env: { HOME: home, [override]: "" } }).path()).toBe(join(home, name));
    });

    it(`uses the path in ${override} when it is set`, () => {
      const folder = join("/elsewhere", "config");

      expect(new NativeHostHomeFolder({ host, env: { HOME: home, [override]: folder } }).path()).toBe(folder);
    });

    it("prefers the home prop over HOME", () => {
      const preferred = join("/users", "grace");

      expect(new NativeHostHomeFolder({ host, env: { HOME: home }, home: preferred }).path()).toBe(
        join(preferred, name),
      );
    });
  });
});
