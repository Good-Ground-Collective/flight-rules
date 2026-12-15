import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EvidenceManifestFile, EvidenceManifestInvalidError } from "../evidence-manifest-validator.js";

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

describe("EvidenceManifestFile", () => {
  it("accepts a manifest in a directory and returns it unchanged", () => {
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
    expect(new EvidenceManifestFile().validate(dir)).toEqual({ path: join(dir, "manifest.json"), manifest });
  });

  it("accepts a path to the manifest file", () => {
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
    expect(new EvidenceManifestFile().validate(join(dir, "manifest.json")).manifest).toEqual(manifest);
  });

  it("names the field that fails the contract", () => {
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ ...manifest, capturedAt: "2026-09-10T03:00:00+00:00" }));
    expect(() => new EvidenceManifestFile().validate(dir)).toThrow(/capturedAt/);
  });

  it("rejects a missing or malformed manifest", () => {
    expect(() => new EvidenceManifestFile().validate(dir)).toThrow(EvidenceManifestInvalidError);
    writeFileSync(join(dir, "manifest.json"), "{nope");
    expect(() => new EvidenceManifestFile().validate(dir)).toThrow(/not valid JSON/);
  });
});
