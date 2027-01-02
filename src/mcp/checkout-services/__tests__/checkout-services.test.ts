import { mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LaunchBoundCheckoutServices } from "../checkout-services.js";

const fixtures: string[] = [];

afterEach(() => {
  for (const path of fixtures.splice(0)) rmSync(path, { recursive: true, force: true });
});

const checkout = (path: string): LaunchBoundCheckoutServices => {
  mkdirSync(path);
  return new LaunchBoundCheckoutServices({ cwd: path, env: { HOME: path } });
};

describe("LaunchBoundCheckoutServices", () => {
  it("rejects calls only for the checkout whose folder was replaced", async () => {
    const scratch = mkdtempSync(join(tmpdir(), "flight-rules-checkout-"));
    fixtures.push(scratch);
    const replaced = checkout(join(scratch, "replaced"));
    const untouched = checkout(join(scratch, "untouched"));
    const input = { type: "feat", scope: "mcp" };

    renameSync(join(scratch, "replaced"), join(scratch, "moved"));
    mkdirSync(join(scratch, "replaced"));

    await expect(replaced.invoke("branch-name", input)).rejects.toMatchObject({
      name: "LaunchCheckoutChangedError",
    });
    await expect(untouched.invoke("branch-name", input)).resolves.toMatchObject({ status: "success" });
  });
});
