import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileEvidenceManifestValidator } from "../evidence-manifest-validator.js";
import { EvidenceManifestInvalidError } from "../evidence-manifest-invalid-error.js";

const manifest = {
  version: 1,
  ticket: "PROJ-123",
  instructions: ["/repo/QA.md"],
  capturedAt: "2026-09-10T03:00:00Z",
  items: [
    { path: "/repo/.claude/evidence/PROJ-123/before.png", kind: "image", phase: "before", caption: "Score reads 0%" },
  ],
};

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fr-manifest-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("FileEvidenceManifestValidator", () => {
  it("accepts a manifest in a directory and returns it unchanged", () => {
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
    expect(new FileEvidenceManifestValidator().validate(dir)).toEqual({ path: join(dir, "manifest.json"), manifest });
  });

  it("accepts a path to the manifest file", () => {
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
    expect(new FileEvidenceManifestValidator().validate(join(dir, "manifest.json")).manifest).toEqual(manifest);
  });

  it("names the field that fails the contract", () => {
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ ...manifest, capturedAt: "2026-09-10T03:00:00+00:00" }));
    expect(() => new FileEvidenceManifestValidator().validate(dir)).toThrow(/capturedAt/);
  });

  it("rejects a missing or malformed manifest", () => {
    expect(() => new FileEvidenceManifestValidator().validate(dir)).toThrow(EvidenceManifestInvalidError);
    writeFileSync(join(dir, "manifest.json"), "{nope");
    expect(() => new FileEvidenceManifestValidator().validate(dir)).toThrow(/not valid JSON/);
  });

  function failure(location: string): EvidenceManifestInvalidError {
    try {
      new FileEvidenceManifestValidator().validate(location);
    } catch (error) {
      if (error instanceof EvidenceManifestInvalidError) return error;
      throw error;
    }
    throw new Error("expected validate to throw");
  }

  it("reports a missing path as not existing and keeps the cause", () => {
    const error = failure(join(dir, "absent"));
    expect(error.message).toMatch(/does not exist/);
    expect(error.cause).toBeInstanceOf(Error);
  });

  it("reports an unreadable manifest that does not exist as not existing and keeps the cause", () => {
    const error = failure(dir);
    expect(error.message).toMatch(/manifest\.json does not exist/);
    expect(error.cause).toBeInstanceOf(Error);
  });

  it("does not report a non-ENOENT stat failure as missing, and keeps the cause", () => {
    writeFileSync(join(dir, "file"), "x");
    const error = failure(join(dir, "file", "manifest.json"));
    expect(error.message).not.toMatch(/does not exist/);
    expect(error.message).toMatch(/cannot be accessed/);
    expect(error.cause).toBeInstanceOf(Error);
  });

  it("keeps the cause when the manifest cannot be read or parsed", () => {
    expect(failure(dir).cause).toBeInstanceOf(Error);
    writeFileSync(join(dir, "manifest.json"), "{nope");
    expect(failure(dir).cause).toBeInstanceOf(SyntaxError);
  });
});
