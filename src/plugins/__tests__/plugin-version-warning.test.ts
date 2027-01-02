import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFlightRules } from "../../flight-rules/flight-rules.js";
import { createHookCommand } from "../../hooks/commands/hook/command.js";
import { LaunchOperationAccessPolicy, MapOperationRegistry } from "../../operations/operation-registry.js";
import { commandVersionTimeoutMs } from "../plugin-version/path-command-version.js";

describe("the plugin version warning", () => {
  let root: string;
  let env: Record<string, string>;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-version-warning-")));
    mkdirSync(join(root, ".git"));
    mkdirSync(join(root, "bin"));
    env = { HOME: root, PATH: `${join(root, "bin")}:/usr/bin:/bin` };
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  /** A `flight-rules` that answers `--version` and fails any other call. */
  const command = (version: string): void => {
    const path = join(root, "bin", "flight-rules");
    writeFileSync(path, `#!/bin/sh\n[ "$*" = "--version" ] || exit 64\necho ${version}\n`);
    chmodSync(path, 0o755);
  };
  const claudePlugin = (version: string): void => {
    mkdirSync(join(root, ".claude", "plugins"), { recursive: true });
    writeFileSync(
      join(root, ".claude", "plugins", "installed_plugins.json"),
      JSON.stringify({ plugins: { "flight-rules@flight-rules": [{ scope: "user", version }] } }),
    );
  };
  const codexPlugin = (version: string): void => {
    mkdirSync(join(root, ".codex", "plugins", "cache", "flight-rules", "flight-rules", version), { recursive: true });
  };

  describe("hook plugin-version", () => {
    beforeEach(() => {
      vi.stubEnv("HOME", env["HOME"]);
      vi.stubEnv("PATH", env["PATH"]);
      vi.stubEnv("CLAUDE_CONFIG_DIR", undefined);
      vi.stubEnv("CODEX_HOME", undefined);
      vi.stubEnv("FLIGHT_RULES_HOST", undefined);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    const run = async (args: string[] = [], stdin = JSON.stringify({ cwd: root, source: "startup" })) => {
      const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
      await createHookCommand(undefined, () => Promise.resolve(stdin))
        .exitOverride()
        .parseAsync(["plugin-version", ...args], { from: "user" });
      return output.mock.calls.map(([chunk]) => String(chunk)).join("");
    };

    it("shows one line with both versions in Claude Code", async () => {
      command("3.67.0");
      claudePlugin("3.72.0");

      const printed = await run(["--harness", "claude-code"]);

      expect(printed.trimEnd()).not.toContain("\n");
      expect(JSON.parse(printed)).toEqual({
        systemMessage: expect.stringMatching(/^flight-rules versions differ: .*3\.67\.0.*3\.72\.0/),
      });
    });

    it("compares with Codex's plugin under --harness codex", async () => {
      command("3.80.0");
      claudePlugin("3.80.0");
      codexPlugin("3.72.0");

      expect(JSON.parse(await run(["--harness", "codex"]))).toEqual({
        systemMessage: expect.stringContaining("codex plugin add flight-rules@flight-rules"),
      });
    });

    it("prints nothing when the versions match", async () => {
      command("3.72.0");
      claudePlugin("3.72.0");

      await expect(run()).resolves.toBe("");
    });

    it.each([
      ["a harness it doesn't know", ["--harness", "cursor"], undefined],
      ["a payload that is not JSON", [], "{"],
      ["a payload with no working directory", [], "{}"],
    ])("prints nothing for %s", async (_title, args, stdin) => {
      command("3.67.0");
      claudePlugin("3.72.0");

      await expect(run(args, stdin)).resolves.toBe("");
    });
  });

  describe("check", () => {
    const check = async () => {
      const core = createFlightRules({ cwd: root, host: "claude", env });
      vi.spyOn(core, "readiness").mockReturnValue({
        inspect: async () => ({ tracker: null, repo: null, checks: [], ok: true, scope: "environment" }),
      });
      vi.spyOn(core, "probe").mockReturnValue({ probe: async () => [] });
      const registry = new MapOperationRegistry({
        operations: core.localOperations().operations(),
        policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "process", "network"] }),
      });
      return registry.invoke("check", {});
    };

    it("adds an advisory plugin-version check when the versions differ", async () => {
      command("3.67.0");
      claudePlugin("3.72.0");

      await expect(check()).resolves.toMatchObject({
        status: "success",
        data: {
          ok: true,
          checks: [
            {
              name: "plugin-version",
              ok: false,
              required: false,
              detail: "the flight-rules command on PATH is 3.67.0, the installed plugin is 3.72.0",
              remedy: expect.stringContaining("Update"),
            },
          ],
        },
      });
    });

    it("adds no check when the versions match", async () => {
      command("3.72.0");
      claudePlugin("3.72.0");

      await expect(check()).resolves.toMatchObject({ status: "success", data: { checks: [] } });
    });
  });

  it.each(["hooks/hooks.json", "adapters/codex/hooks.json"])(
    "is registered for new sessions in %s with a timeout longer than the command may take",
    (file) => {
      const { hooks } = JSON.parse(readFileSync(join(import.meta.dirname, "../../..", file), "utf8"));

      expect(hooks.SessionStart).toMatchObject([{ matcher: "startup" }]);
      expect(hooks.SessionStart[0].hooks[0].timeout * 1000).toBeGreaterThan(commandVersionTimeoutMs);
    },
  );
});
